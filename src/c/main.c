#include <pebble.h>
#include "reader.h"
#include "editor.h"
#include "gesture.h"
#include "image_transfer.h"
#include "layout.h"
#include "round_reader.h"
#define MIN(a,b) ((a)<(b)?(a):(b))
#define MAX(a,b) ((a)>(b)?(a):(b))
typedef enum { HOME,READING,ACTIONS,LINKS,SETTINGS,BOOKMARKS,BOOKMARK_EDIT,KEYBOARD,REVIEW,DELETE_CONFIRM,ALERT,LINK_ACTIONS,IMAGES,IMAGE_VIEW,BOOKMARK_RESULTS } Screen;
static Window *window;
static Layer *body,*chrome;
static BrowserLayout viewport;
static RoundView round_view;
static bool round_valid;
static const Reader *round_source;
static int round_scroll,round_height;
static GFont font;
static AppTimer *timer,*startup,*inline_timer,*position_timer;
static bool retry_alert,continue_alert,position_dirty;
typedef struct {char session[40],doc[16];int page,scroll;} ReadingPosition;
static ReadingPosition saved_position;
static Reader reader,preview;
static Editor editor;
static char bookmark_query[URL_CAP];
static int bookmark_search_offset;
static Screen bookmark_search_return=HOME;
static GBitmap *image;
static int image_received,image_width,image_height,image_offset;
static bool images_enabled=false; // Fresh installs opt in to image downloads.
static ReaderImage inline_images[READER_IMAGES];
static int inline_count,inline_target=-1,inline_loaded=-1;
static uint32_t inline_failed;
static char original[URL_CAP],link_target[16],link_title[104];
static char wire[WIRE_CAP],title[104]="Leaf Browser",note[128]="Choose a bookmark or enter a URL",session[40],doc[16],op[24];
static char ids[MENU_CAP][16],labels[MENU_CAP][84];
static int received,expected,request_id,transfer_status,selected,count,page,pages,scroll_line,font_index,font_style,link_offset,bookmark_revision,list_offset,home_offset,bookmark_offset,link_selected;
static int keyboard_page,preview_scroll;
static bool busy,ready,light=true,truncated,full,has_page,font_owned,upper,touch_enabled=true,touch_subscribed,tall_items=true;
static Screen screen=HOME,busy_screen,settings_return=HOME,keyboard_return=HOME,alert_return=HOME,link_return=READING;
static Gesture gesture;
static Screen touch_screen;
static int touch_selected;
static const uint32_t fonts[]={RESOURCE_ID_FONT_READER_12,RESOURCE_ID_FONT_READER_16,RESOURCE_ID_FONT_READER_20};
static const char *styles[]={"Monospace","Sans","Sans bold"},*sizes[]={"Small","Medium","Large"};
static const char *actions[]={"Links on this page","Next text page","Previous text page","Save bookmark","Refresh website","Full page / Reader","Font size","Light / Dark","Home","Search this site","Images on this page","Settings"};
static void select_click(ClickRecognizerRef r,void *ctx);
static void back(ClickRecognizerRef r,void *ctx);
static void touch_sync(void);
static bool request(const char *operation,const char *choice);
static void begin_search(Screen from);
static void schedule_inline(void);
static GColor bg(void){return light?GColorWhite:GColorBlack;}
static GColor fg(void){return light?GColorBlack:GColorWhite;}
static int max_scroll(void);
static bool round_display(void){
#if defined(PBL_ROUND)
 return true;
#else
 return false;
#endif
}
static int header_height(void){return round_display()?52:28;}
static int body_height(void){int h=viewport.height;if(screen==KEYBOARD||screen==REVIEW)h-=round_display()?52:36;else if(round_display())h-=16;return h-header_height();}
static bool contains(GRect r,int x,int y){return x>=r.origin.x&&y>=r.origin.y&&x<r.origin.x+r.size.w&&y<r.origin.y+r.size.h;}
static GRect footer_rect(int count,int index){
 int width=viewport.width,y=viewport.height-36,height=36,left=0;
 if(round_display()){y=214;height=26;BrowserSpan s=browser_round_span(width,y,height,4);left=s.x;width=s.width;}
 int x=left+index*width/count,right=left+(index+1)*width/count;return GRect(x,y,right-x,height);
}
static GRect key_rect(int index){
 int row=index/4,col=index%4;
 if(round_display()){int y=78+row*32;BrowserSpan s=browser_round_span(viewport.width,y,32,4);int x=s.x+col*s.width/4,right=s.x+(col+1)*s.width/4;return GRect(x,y,right-x,32);}
 int h=(layer_get_bounds(body).size.h-36)/4,w=viewport.width/4;return GRect(col*w,64+row*h,w,h);
}
static void redraw(void){
 round_valid=false;
 if(body&&chrome){GRect frame=layer_get_frame(body);int height=body_height();if(frame.size.h!=height){frame.size.h=height;layer_set_frame(body,frame);if(screen==READING)scroll_line=MIN(scroll_line,max_scroll());gesture_cancel(&gesture);}}
 if(body)layer_mark_dirty(body);
 if(chrome)layer_mark_dirty(chrome);
 schedule_inline();
}
static void notice(const char *s){snprintf(note,sizeof(note),"%s",s);redraw();}
static void stop_timer(void){if(timer){app_timer_cancel(timer);timer=NULL;}}
static void show_alert(const char *s){retry_alert=continue_alert=false;if(screen!=ALERT)alert_return=screen;screen=ALERT;notice(s);}
static bool navigation_op(void){return !strcmp(op,"openUrl")||!strcmp(op,"siteSearch")||!strcmp(op,"resume")||!strcmp(op,"bookmarkOpen")||!strcmp(op,"link")||!strcmp(op,"tapLink")||!strcmp(op,"refresh")||!strcmp(op,"retry");}
static void navigation_error(const char *s){bool retry=navigation_op();char message[128];snprintf(message,sizeof(message),retry?"%.89s\nSelect: Retry / Back: Dismiss":"%.127s",s);show_alert(message);retry_alert=retry;}
static void checkpoint_position(void *ctx){
 position_timer=NULL;
 if(position_dirty&&has_page){snprintf(saved_position.session,sizeof(saved_position.session),"%s",session);snprintf(saved_position.doc,sizeof(saved_position.doc),"%s",doc);saved_position.page=page;saved_position.scroll=scroll_line;persist_write_data(7,&saved_position,sizeof(saved_position));}
 if(!position_dirty||!ready)return;
 if(busy){position_timer=app_timer_register(1000,checkpoint_position,NULL);return;}
 DictionaryIterator *it=NULL;if(app_message_outbox_begin(&it)!=APP_MSG_OK||!it){position_timer=app_timer_register(1000,checkpoint_position,NULL);return;}
 dict_write_cstring(it,MESSAGE_KEY_Op,"checkpoint");dict_write_int32(it,MESSAGE_KEY_Request,0);dict_write_cstring(it,MESSAGE_KEY_Session,saved_position.session);dict_write_cstring(it,MESSAGE_KEY_Doc,saved_position.doc);dict_write_int32(it,MESSAGE_KEY_Page,saved_position.page);dict_write_int32(it,MESSAGE_KEY_Scroll,saved_position.scroll);
 if(app_message_outbox_send()==APP_MSG_OK)position_dirty=false;else position_timer=app_timer_register(1000,checkpoint_position,NULL);
}
static void position_changed(void){position_dirty=true;if(position_timer)app_timer_cancel(position_timer);position_timer=app_timer_register(750,checkpoint_position,NULL);}
static void clear_image(void){if(image)gbitmap_destroy(image);image=NULL;image_received=image_width=image_height=0;inline_loaded=-1;}
static bool inline_busy(void){return busy&&!strcmp(op,"inlineImage");}
static void fail(const char *s){
 if(!strcmp(op,"inlineImage")){if(inline_target>=0&&inline_target<32)inline_failed|=1u<<inline_target;clear_image();busy=false;stop_timer();APP_LOG(APP_LOG_LEVEL_WARNING,"INLINE image %d: %.80s",inline_target,s);redraw();return;}
 if(!strcmp(op,"image")){clear_image();}busy=false;stop_timer();navigation_error(s);
}
static int line_height(void){static const int mono[]={17,21,26},sans[]={18,22,30};return font_style?sans[font_index]:mono[font_index];}
static int measure(const char *text,void *ctx){return graphics_text_layout_get_content_size(text,font,GRect(0,0,2000,80),GTextOverflowModeWordWrap,GTextAlignmentLeft).w;}
static const RoundView *round_layout(const Reader *r,int scroll){
 int height=layer_get_bounds(body).size.h;
 if(!round_valid||round_source!=r||round_scroll!=scroll||round_height!=height){round_view_layout(&round_view,r,scroll,viewport.width,header_height(),height,line_height(),measure,NULL,r==&reader&&images_enabled?inline_images:NULL,r==&reader&&images_enabled?inline_count:0);round_source=r;round_scroll=scroll;round_height=height;round_valid=true;}
 return &round_view;
}
static int visible(void){
 if(round_display()&&has_page){const RoundView *v=round_layout(&reader,scroll_line);if(v->at_end)return MAX(1,reader.lines-scroll_line);int end=scroll_line;while(end+1<reader.lines&&reader.starts[end+1]<v->end_offset)end++;return MAX(1,MIN(end-scroll_line+1,(int)reader.lines-scroll_line-1));}
 return MAX(1,layer_get_bounds(body).size.h/line_height());
}
static int max_scroll(void){if(round_display()&&has_page){const RoundView *v=round_layout(&reader,scroll_line);return v->at_end?MIN(scroll_line,MAX(0,(int)reader.lines-1)):MAX(0,(int)reader.lines-1);}return MAX(0,(int)reader.lines-visible());}
static int wrap_width(void){if(round_display())return browser_round_span(viewport.width,header_height(),line_height()+3,6).width;return layer_get_bounds(body).size.w-16;}
static void wrap(void){
 round_valid=false;reader_wrap_pixels(&reader,wrap_width(),measure,NULL);
 for(int i=0;i<inline_count;i++)inline_images[i].rows=0;
 if(images_enabled&&!reader_layout_images(&reader,inline_images,inline_count,IMAGE_SIDE+line_height()+8,line_height()))inline_count=0;
 scroll_line=MIN(scroll_line,max_scroll());
}
static bool load_font(int style,int size){
 static const char *regular[]={FONT_KEY_GOTHIC_14,FONT_KEY_GOTHIC_18,FONT_KEY_GOTHIC_24};
 static const char *bold[]={FONT_KEY_GOTHIC_14_BOLD,FONT_KEY_GOTHIC_18_BOLD,FONT_KEY_GOTHIC_24_BOLD};
 GFont next=style?fonts_get_system_font(style==1?regular[size]:bold[size]):fonts_load_custom_font(resource_get_handle(fonts[size]));
 if(!next){show_alert("Could not load font");return false;}
 if(font&&font_owned)fonts_unload_custom_font(font);
 font=next;font_owned=style==0;font_style=style;font_index=size;
 persist_write_int(1,size);persist_write_int(3,style);
 if(has_page){int anchor=reader.starts[MIN(scroll_line,MAX(0,(int)reader.lines-1))];wrap();scroll_line=0;while(scroll_line+1<reader.lines&&reader.starts[scroll_line+1]<=anchor)scroll_line++;scroll_line=MIN(scroll_line,max_scroll());}
 return true;
}
static void toggle_theme(void){light=!light;persist_write_bool(2,light);window_set_background_color(window,bg());redraw();}
static void local_home(void){count=3;snprintf(ids[0],16,"resume");snprintf(labels[0],84,"Last visited (none)");snprintf(ids[1],16,"url");snprintf(labels[1],84,"Enter URL");snprintf(ids[2],16,"settings");snprintf(labels[2],84,"Settings");selected=0;}

static void insert_row(int at,const char *id,const char *label){if(count>=MENU_CAP)return;for(int i=count;i>at;i--){memcpy(ids[i],ids[i-1],sizeof(ids[i]));memcpy(labels[i],labels[i-1],sizeof(labels[i]));}snprintf(ids[at],16,"%.15s",id);snprintf(labels[at],84,"%.83s",label);count++;}
static void timeout(void *ctx){timer=NULL;fail("Phone timeout. Try the action again.");}
static void reset_timeout(void){stop_timer();timer=app_timer_register(30000,timeout,NULL);}
static bool request(const char *operation,const char *choice){
 if(busy&&!inline_busy())return false;
 if(inline_busy()){busy=false;stop_timer();clear_image();}
 if((!strcmp(operation,"image")||!strcmp(operation,"inlineImage"))&&!images_enabled){show_alert("Enable Images in Settings first.");return false;}
 if(!strcmp(operation,"image")||!strcmp(operation,"inlineImage"))clear_image();
 if(!strcmp(operation,"inlineImage"))inline_target=choice?atoi(choice):-1;
 if(!ready&&strcmp(operation,"hello")){show_alert("Waiting for phone. Your draft is kept.");return false;}
 DictionaryIterator *it=NULL;
 if(app_message_outbox_begin(&it)!=APP_MSG_OK||!it){show_alert("Bluetooth busy. Try again.");return false;}
 if(request_id==INT32_MAX)request_id=0;
 request_id++;
 dict_write_cstring(it,MESSAGE_KEY_Op,operation);dict_write_int32(it,MESSAGE_KEY_Request,request_id);dict_write_cstring(it,MESSAGE_KEY_Session,session);
 if(has_page){dict_write_cstring(it,MESSAGE_KEY_Doc,doc);dict_write_int32(it,MESSAGE_KEY_Page,page);dict_write_int32(it,MESSAGE_KEY_Scroll,scroll_line);}
 if(choice)dict_write_cstring(it,MESSAGE_KEY_Choice,choice);
 if(!strcmp(operation,"openUrl")||!strcmp(operation,"siteSearch")||!strcmp(operation,"bookmarkSearch")||!strcmp(operation,"bookmarkSave"))dict_write_cstring(it,MESSAGE_KEY_Url,editor.url);
 if(!strcmp(operation,"bookmarkSave"))dict_write_cstring(it,MESSAGE_KEY_Label,editor.label);
 if(!strncmp(operation,"bookmark",8))dict_write_int32(it,MESSAGE_KEY_Revision,(!strcmp(operation,"bookmarkGet")||!strcmp(operation,"bookmarkOpen"))?bookmark_revision:editor.revision);
 snprintf(op,sizeof(op),"%s",operation);received=expected=0;transfer_status=0;
 if(app_message_outbox_send()!=APP_MSG_OK){show_alert("Cannot send request. Try again.");return false;}
 if(!strcmp(operation,"cancel")||!strcmp(operation,"hello"))return true;
 busy_screen=screen;busy=true;reset_timeout();if(!strcmp(operation,"inlineImage"))redraw();else notice("Loading from phone...");return true;
}
static bool inline_visible(int i){if(round_display()){const RoundView *v=round_layout(&reader,scroll_line);for(int row=0;row<v->count;row++)if(v->rows[row].image_index==i&&v->rows[row].y<layer_get_bounds(body).size.h&&v->rows[row].y+v->rows[row].height>0)return true;return false;}return inline_images[i].rows&&inline_images[i].line<scroll_line+visible()&&inline_images[i].line+inline_images[i].rows>scroll_line;}
static int inline_candidate(void){
 for(int i=0;i<inline_count;i++)if(inline_visible(i)&&inline_images[i].id==inline_loaded)return -1;
 for(int i=0;i<inline_count;i++)if(inline_visible(i)&&!(inline_failed&(1u<<inline_images[i].id)))return inline_images[i].id;
 return -1;
}
static void load_inline(void *ctx){inline_timer=NULL;if(screen!=READING||!images_enabled||busy||!has_page||!ready)return;int id=inline_candidate();if(id<0)return;char choice[12];snprintf(choice,sizeof(choice),"%d",id);request("inlineImage",choice);}
static void schedule_inline(void){
 if(inline_timer){app_timer_cancel(inline_timer);inline_timer=NULL;}
 if(screen!=READING||!images_enabled||!has_page||!ready||busy)return;
 bool retained=false;for(int i=0;i<inline_count;i++)if(inline_visible(i)&&inline_images[i].id==inline_loaded)retained=true;
 if(!retained&&image)clear_image();
 if(inline_candidate()>=0)inline_timer=app_timer_register(400,load_inline,NULL);
}
static void toggle_images(void){
 int anchor=has_page?reader.starts[MIN(scroll_line,MAX(0,(int)reader.lines-1))]:0;
 images_enabled=!images_enabled;persist_write_bool(6,images_enabled);
 if(!images_enabled){if(inline_busy())request("cancel",NULL);clear_image();}
 if(has_page){wrap();scroll_line=0;while(scroll_line+1<reader.lines&&reader.starts[scroll_line+1]<=anchor)scroll_line++;scroll_line=MIN(scroll_line,max_scroll());}
}
static void parse_list(void){
 count=0;list_offset=0;char *line=wire;
 while(line&&*line&&count<MENU_CAP){char *end=strchr(line,'\n');if(end)*end=0;char *tab=strchr(line,'\t');if(tab){*tab=0;if(!strcmp(line,"@revision"))bookmark_revision=atoi(tab+1);else if(!strcmp(line,"@offset"))list_offset=atoi(tab+1);else if(!strcmp(line,"@total")){}else{snprintf(ids[count],16,"%.15s",line);snprintf(labels[count],84,"%.83s",tab+1);count++;}}line=end?end+1:NULL;}
 selected=0;
}
static bool parse_page(void){
 char *nl=strchr(wire,'\n');if(!nl)return false;*nl=0;char *parts[7],*s=wire;
 for(int i=0;i<7;i++){parts[i]=s;if(i<6){s=strchr(s,'\t');if(!s)return false;*s++=0;}}
 char *end;long did=strtol(parts[0],&end,10);if(*end||did<=0)return false;
 long vals[6];for(int i=0;i<6;i++){vals[i]=strtol(parts[i+1],&end,10);if(*end||vals[i]<0||vals[i]>100000)return false;}
 if(vals[1]<1||vals[0]>=vals[1]||vals[2]>3072||vals[3]>1||vals[4]>1||vals[5]>READER_IMAGES)return false;
 char *t=nl+1,*text=strchr(t,'\n');if(!text)return false;*text++=0;
 ReaderImage next_images[READER_IMAGES]={0};
 if(vals[5]){
  char *entry=text;text=strchr(text,'\n');if(!text)return false;*text++=0;
  for(int i=0;i<vals[5];i++){
   if(!entry||!*entry){return false;}char *next=strchr(entry,';');if(next)*next++=0;
   long fields[3];char *field=entry,*limit;
   for(int j=0;j<3;j++){fields[j]=strtol(field,&limit,10);if(limit==field||*limit!=(j<2?',':0))return false;field=limit+1;}
   long id=fields[0],start=fields[1],end=fields[2];if(id<0||id>=READER_IMAGES||start<0||end<=start||end>(long)strlen(text)||(i&&start<next_images[i-1].end))return false;
   next_images[i]=(ReaderImage){.id=id,.start=start,.end=end};entry=next;
  }if(entry)return false;
 }
 if(strlen(text)>=TEXT_CAP)return false;
 clear_image();inline_failed=0;inline_count=vals[5];memcpy(inline_images,next_images,sizeof(inline_images));
 gesture_cancel(&gesture);
 snprintf(doc,sizeof(doc),"%ld",did);snprintf(title,sizeof(title),"%s",t);snprintf(reader.text,sizeof(reader.text),"%s",text);
 page=vals[0];pages=vals[1];scroll_line=vals[2];truncated=vals[3];full=vals[4];has_page=true;screen=READING;wrap();
 APP_LOG(APP_LOG_LEVEL_INFO,"PAGE %s %d/%d lines=%d",doc,page+1,pages,reader.lines);return true;
}
static bool parse_bookmark(void){
 char *a=strchr(wire,'\n');if(!a)return false;*a++=0;char *b=strchr(a,'\n');if(!b)return false;*b++=0;
 char *tab=strchr(wire,'\t');if(!tab||strlen(a)>=NAME_CAP||strlen(b)>=URL_CAP)return false;*tab++=0;
 memset(&editor,0,sizeof(editor));editor.revision=atoi(wire);editor.target=atoi(tab);snprintf(editor.label,NAME_CAP,"%s",a);snprintf(editor.url,URL_CAP,"%s",b);screen=BOOKMARK_EDIT;selected=0;return true;
}
static bool number(Tuple *t){return t&&(t->type==TUPLE_INT||t->type==TUPLE_UINT)&&t->length==4;}
static bool string(Tuple *t){return t&&t->type==TUPLE_CSTRING&&t->length>0&&memchr((const char *)t->value,0,t->length)==(const char *)t->value+t->length-1;}
static void receive(DictionaryIterator *it,void *ctx){
 Tuple *rid=dict_find(it,MESSAGE_KEY_Request),*sid=dict_find(it,MESSAGE_KEY_Session),*data=dict_find(it,MESSAGE_KEY_Data),*status=dict_find(it,MESSAGE_KEY_Status);
 if(!number(rid)||!string(sid)||!string(data)||!number(status)||sid->length>sizeof(session))return;
 if(rid->value->int32==0){
  bool changed=strcmp(session,sid->value->cstring)!=0;
  if(changed){busy=false;stop_timer();has_page=false;doc[0]=0;if(screen==READING||screen==ACTIONS||screen==LINKS||screen==IMAGES||screen==IMAGE_VIEW){clear_image();screen=HOME;local_home();}}
  snprintf(session,sizeof(session),"%s",sid->value->cstring);ready=true;if(saved_position.doc[0]&&!strcmp(saved_position.session,session)){position_dirty=true;checkpoint_position(NULL);}if(startup){app_timer_cancel(startup);startup=NULL;}
  if(!strcmp(data->value->cstring,"open")){if(!busy&&screen!=KEYBOARD&&screen!=REVIEW&&screen!=BOOKMARK_EDIT){has_page=false;request("current",NULL);}}
  else if(!busy&&screen==HOME)request("home",NULL);
  return;
 }
 if(!busy||rid->value->int32!=request_id||strcmp(session,sid->value->cstring))return;
 Tuple *off=dict_find(it,MESSAGE_KEY_Offset),*total=dict_find(it,MESSAGE_KEY_Total);if(!number(off)||!number(total)){fail("Invalid phone response.");return;}
 int st=status->value->int32;
 if(st==206){
  Tuple *width=dict_find(it,MESSAGE_KEY_Width),*height=dict_find(it,MESSAGE_KEY_Height);
  if((strcmp(op,"image")&&strcmp(op,"inlineImage"))||!images_enabled||!number(width)||!number(height)||!image_dimensions(width->value->int32,height->value->int32,total->value->int32)||(transfer_status&&transfer_status!=206)){fail("Invalid image response.");return;}
  int w=width->value->int32,h=height->value->int32;
  if(!image){if(off->value->int32!=0){fail("Image transfer interrupted.");return;}image=gbitmap_create_blank(GSize(w,h),GBitmapFormat8Bit);if(!image){fail("Not enough memory for image.");return;}image_width=w;image_height=h;}
  int stride=gbitmap_get_bytes_per_row(image);
  if(w!=image_width||h!=image_height||!image_append(gbitmap_get_data(image),(size_t)stride*h,stride,w,h,&image_received,off->value->int32,total->value->int32,data->value->cstring,data->length-1)){fail("Image transfer interrupted.");return;}
  transfer_status=206;reset_timeout();if(image_received==total->value->int32){busy=false;stop_timer();if(!strcmp(op,"inlineImage")){inline_loaded=inline_target;APP_LOG(APP_LOG_LEVEL_INFO,"INLINE ready %d",inline_loaded);redraw();}else{screen=IMAGE_VIEW;notice("Back: image list");}}return;
 }

 if((transfer_status&&st!=transfer_status)||!transfer_append(wire,&received,&expected,off->value->int32,total->value->int32,data->value->cstring,data->length-1)){fail("Transfer interrupted. Try again.");return;}
 transfer_status=st;reset_timeout();if(received!=expected)return;busy=false;stop_timer();
 if(st>=400){if(!strcmp(op,"inlineImage"))fail(wire);else navigation_error(wire);return;}
 if((!strcmp(op,"tapLink")||!strcmp(op,"holdLink"))&&!strcmp(wire,"NO_LINK")){screen=ACTIONS;selected=0;}
 else if(!strcmp(op,"home")){parse_list();home_offset=list_offset;insert_row(count,"bookmarkSearch","Search bookmarks");insert_row(count,"url","Enter URL");insert_row(count,"settings","Settings");screen=HOME;notice("Select or tap to open");}
 else if(!strcmp(op,"searchReady")&&!strcmp(wire,"SEARCH")){begin_search(busy_screen);}
 else if(!strcmp(op,"bookmarkList")){parse_list();bookmark_offset=list_offset;insert_row(0,"add","Add bookmark");insert_row(1,"search","Search bookmarks");screen=BOOKMARKS;notice("Select or tap to add / edit");}
 else if(!strcmp(op,"bookmarkSearch")){parse_list();bookmark_search_offset=list_offset;screen=BOOKMARK_RESULTS;notice(count?"Select: open bookmark / Back: return":"No matching bookmarks / Back: return");}
 else if(!strcmp(op,"bookmarkGet")){if(!parse_bookmark())fail("Invalid bookmark response.");else notice("Select a field to edit");}
 else if(!strcmp(op,"bookmarkSave")||!strcmp(op,"bookmarkDelete")){screen=BOOKMARKS;request("bookmarkList",NULL);}
 else if(!strcmp(op,"holdLink")&&!strncmp(wire,"LINK\n",5)){char *value=wire+5,*nl=strchr(value,'\n');if(!nl){fail("Invalid link response.");return;}*nl++=0;snprintf(link_target,sizeof(link_target),"%.15s",value);snprintf(link_title,sizeof(link_title),"%.103s",nl);link_return=READING;link_selected=0;screen=LINK_ACTIONS;selected=0;}
 else if(!strcmp(op,"bookmarkLink")){screen=link_return;selected=link_selected;show_alert(wire);}
 else if(!strcmp(op,"imageList")){parse_list();screen=IMAGES;notice("Select an image to load / Back: page");}
 else if(!strcmp(op,"links")){parse_list();screen=LINKS;notice("Select: follow link / Back: page");}
 else if(!strcmp(op,"bookmark")){screen=READING;notice(wire);}
 else if(!strcmp(wire,"HOME")){has_page=false;screen=HOME;request("home",NULL);}
 else if(!parse_page())fail("Invalid document response.");
 else notice(truncated?"Content limit reached / Select: actions":"Up/Down: scroll / Select: actions");
 redraw();
}
static void dropped(AppMessageResult result,void *ctx){if(busy)fail("Bluetooth interrupted. Try again.");}
static void out_failed(DictionaryIterator *it,AppMessageResult reason,void *ctx){if(busy)fail("Phone unavailable. Check Bluetooth.");}
static int row_count(void){switch(screen){case ACTIONS:return ARRAY_LENGTH(actions)+(truncated?1:0);case SETTINGS:return 8;case BOOKMARK_EDIT:return editor.target>=0?4:3;case DELETE_CONFIRM:case LINK_ACTIONS:return 2;case KEYBOARD:return 20;default:return count;}}
static const char *row_label(int i){
 static char label[96];
 if(screen==ACTIONS)return i==(int)ARRAY_LENGTH(actions)?"Content shortened (limit)":actions[i];
 if(screen==SETTINGS){if(i==0)snprintf(label,sizeof(label),"Theme: %s",light?"Light":"Dark");else if(i==1)snprintf(label,sizeof(label),"Font: %s",styles[font_style]);else if(i==2)snprintf(label,sizeof(label),"Size: %s",sizes[font_index]);else if(i==3)return "Manage bookmarks";else if(i==4)snprintf(label,sizeof(label),"Touch: %s",touch_enabled?"On":"Off");else if(i==5)snprintf(label,sizeof(label),"Taller items: %s",tall_items?"On":"Off");else if(i==6)return "Search this site";else snprintf(label,sizeof(label),"Images: %s",images_enabled?"On":"Off");return label;}
 if(screen==BOOKMARK_EDIT){if(i==0)snprintf(label,sizeof(label),"Name: %.80s",editor.label);else if(i==1)snprintf(label,sizeof(label),"URL: %.80s",editor.url);else return i==2?"Save bookmark":"Delete bookmark";return label;}
 if(screen==LINK_ACTIONS)return i?"Save bookmark":"Open link";
 if(screen==DELETE_CONFIRM)return i?"Delete bookmark":"Keep bookmark";
 return labels[i];
}
static int row_height(void){return tall_items?48:30;}
static int menu_first(int rows){return MAX(0,selected-rows+1);}
static int divider_index(void){if(screen==HOME)for(int i=0;i<count;i++)if(!strcmp(ids[i],"url"))return i;return -1;}
static int menu_row_y(int index,int first){int divider=divider_index();return (index-first)*row_height()+((divider>=first&&index>=divider)?8:0);}
static void draw_inline_at(GContext *g,const ReaderImage *im,int y){
 int width=layer_get_bounds(body).size.w,x=(width-IMAGE_SIDE)/2,top=y+line_height()+4;
 char caption[96];int n=MIN((int)sizeof(caption)-1,im->end-im->start);memcpy(caption,reader.text+im->start,n);caption[n]=0;
 BrowserSpan span=round_display()?browser_round_span(width,header_height()+y,line_height()+3,6):(BrowserSpan){6,width-14};
 if(span.width>0)graphics_draw_text(g,caption,font,GRect(span.x,y,span.width,line_height()+3),GTextOverflowModeTrailingEllipsis,GTextAlignmentLeft,NULL);
 if(image&&inline_loaded==im->id){GSize size=gbitmap_get_bounds(image).size;graphics_context_set_compositing_mode(g,GCompOpSet);graphics_draw_bitmap_in_rect(g,image,GRect((width-size.w)/2,top+(IMAGE_SIDE-size.h)/2,size.w,size.h));}
 else{
  graphics_context_set_stroke_color(g,light?GColorLightGray:GColorDarkGray);graphics_draw_rect(g,GRect(x,top,IMAGE_SIDE,IMAGE_SIDE));
  const char *label=inline_failed&(1u<<im->id)?"Image unavailable":inline_busy()&&inline_target==im->id?"Loading image...":"Image / tap to load";
  graphics_draw_text(g,label,fonts_get_system_font(FONT_KEY_GOTHIC_14),GRect(x+4,top+38,IMAGE_SIDE-8,40),GTextOverflowModeWordWrap,GTextAlignmentCenter,NULL);
 }
}
static void draw_text_lines(GContext *g,Reader *r,int scroll,int height){
 if(round_display()){const RoundView *v=round_layout(r,scroll);for(int i=0;i<v->count;i++){const RoundRow *row=&v->rows[i];if(row->image_index>=0){draw_inline_at(g,&inline_images[row->image_index],row->y);continue;}int end=row->end;while(end>row->start&&(r->text[end-1]=='\n'||r->text[end-1]==' '))end--;char text[64];int n=MIN(63,end-row->start);memcpy(text,r->text+row->start,n);text[n]=0;graphics_draw_text(g,text,font,GRect(row->x,row->y,row->width,line_height()+3),GTextOverflowModeTrailingEllipsis,GTextAlignmentLeft,NULL);}return;}
 int rows=MAX(1,height/line_height());for(int i=scroll;i<r->lines&&i<scroll+rows;i++){
  int inline_index=r==&reader&&images_enabled?reader_image_at_line(inline_images,inline_count,i):-1;
  if(inline_index>=0){draw_inline_at(g,&inline_images[inline_index],((int)inline_images[inline_index].line-scroll)*line_height());i=inline_images[inline_index].line+inline_images[inline_index].rows-1;continue;}
  int start=r->starts[i],end=i+1<r->lines?r->starts[i+1]:strlen(r->text);while(end>start&&(r->text[end-1]=='\n'||r->text[end-1]==' '))end--;
  char line[64];int n=MIN(63,end-start);memcpy(line,r->text+start,n);line[n]=0;
  graphics_draw_text(g,line,font,GRect(6,(i-scroll)*line_height(),layer_get_bounds(body).size.w-14,line_height()+3),GTextOverflowModeTrailingEllipsis,GTextAlignmentLeft,NULL);
 }
}
static void draw_keyboard(Layer *layer,GContext *g){
 GRect b=layer_get_bounds(layer);char draft[64];char *text=editor_text(&editor);size_t start=editor.cursor>22?editor.cursor-22:0,n=MIN(22,editor.cursor-start);memcpy(draft,text+start,n);draft[n]='|';snprintf(draft+n+1,sizeof(draft)-n-1,"%.20s",text+editor.cursor);
 BrowserSpan draft_span=round_display()?browser_round_span(b.size.w,header_height(),26,6):(BrowserSpan){6,b.size.w-12};
 graphics_draw_text(g,draft,fonts_get_system_font(FONT_KEY_GOTHIC_14),GRect(draft_span.x,0,draft_span.width,round_display()?26:32),GTextOverflowModeTrailingEllipsis,GTextAlignmentLeft,NULL);
 for(int i=0;i<KEY_COUNT;i++){GRect cell=key_rect(i);cell.origin.y-=header_height();int x=cell.origin.x,y=cell.origin.y,w=cell.size.w,h=cell.size.h;char key[3]={keyboard_key(keyboard_page,i,upper),0,0};bool shift=key[0]=='^';if(shift){key[0]='A';key[1]='a';}
  graphics_context_set_fill_color(g,selected==i?(light?GColorCeleste:GColorMidnightGreen):bg());graphics_fill_rect(g,GRect(x+1,y+1,w-2,h-2),3,GCornersAll);
  graphics_draw_text(g,key,fonts_get_system_font(h<26?FONT_KEY_GOTHIC_18_BOLD:FONT_KEY_GOTHIC_24_BOLD),GRect(x,y-1,w,h+2),GTextOverflowModeTrailingEllipsis,GTextAlignmentCenter,NULL);
 }
}
static void draw_row_icon(GContext *g,const char *id,int left,int y,int height){
 int x=left+7,cy=y+height/2;graphics_context_set_stroke_color(g,fg());
 if(!strcmp(id,"resume")){graphics_draw_circle(g,GPoint(x,cy),7);graphics_draw_line(g,GPoint(x,cy-4),GPoint(x,cy));graphics_draw_line(g,GPoint(x,cy),GPoint(x+4,cy+2));}
 else if(!strcmp(id,"url")){graphics_draw_circle(g,GPoint(x,cy),7);graphics_draw_line(g,GPoint(x-7,cy),GPoint(x+7,cy));graphics_draw_line(g,GPoint(x,cy-7),GPoint(x,cy+7));graphics_draw_line(g,GPoint(x-5,cy-4),GPoint(x+5,cy-4));graphics_draw_line(g,GPoint(x-5,cy+4),GPoint(x+5,cy+4));}
 else {graphics_draw_circle(g,GPoint(x,cy),4);graphics_draw_circle(g,GPoint(x,cy),1);static const GPoint rays[]={{-7,0},{7,0},{0,-7},{0,7},{-5,-5},{5,5},{-5,5},{5,-5}};for(unsigned i=0;i<ARRAY_LENGTH(rays);i++)graphics_draw_line(g,GPoint(x+rays[i].x,cy+rays[i].y),GPoint(x+rays[i].x*4/7,cy+rays[i].y*4/7));}
}
static void draw_body(Layer *layer,GContext *g){
 GRect b=layer_get_bounds(layer);graphics_context_set_fill_color(g,bg());graphics_fill_rect(g,b,0,GCornerNone);graphics_context_set_text_color(g,fg());
 if(screen==IMAGE_VIEW){if(image){GSize size=gbitmap_get_bounds(image).size;graphics_context_set_compositing_mode(g,GCompOpSet);graphics_draw_bitmap_in_rect(g,image,GRect((b.size.w-size.w)/2,(b.size.h-size.h)/2,size.w,size.h));}return;}
 if(screen==KEYBOARD){draw_keyboard(layer,g);return;}
 if(screen==ALERT){BrowserSpan span=round_display()?browser_round_span(b.size.w,header_height()+12,b.size.h-40,8):(BrowserSpan){8,b.size.w-16};graphics_draw_text(g,note,fonts_get_system_font(FONT_KEY_GOTHIC_24),GRect(span.x,12,span.width,b.size.h-40),GTextOverflowModeWordWrap,GTextAlignmentLeft,NULL);return;}
 if(screen==READING||screen==REVIEW){
  draw_text_lines(g,screen==READING?&reader:&preview,screen==READING?scroll_line:preview_scroll,b.size.h);
  if(screen==READING){
   int thumb=MAX(8,(b.size.h-2)*visible()/MAX(visible(),reader.lines)),y=max_scroll()?scroll_line*(b.size.h-2-thumb)/max_scroll():0;
   if(round_display()){for(int row=1;row<b.size.h-1;row++){BrowserSpan span=browser_round_span(b.size.w,header_height()+row,1,2);int right=span.x+span.width-1;graphics_context_set_stroke_color(g,row>=y&&row<y+thumb?GColorCadetBlue:light?GColorLightGray:GColorDarkGray);graphics_draw_line(g,GPoint(right-1,row),GPoint(right,row));}}
   else{graphics_context_set_fill_color(g,light?GColorLightGray:GColorDarkGray);graphics_fill_rect(g,GRect(b.size.w-3,1,2,b.size.h-2),0,GCornerNone);graphics_context_set_fill_color(g,GColorCadetBlue);graphics_fill_rect(g,GRect(b.size.w-3,1+y,2,thumb),0,GCornerNone);}
  }return;
 }
 int height=row_height(),rows=b.size.h/height,n=row_count(),start=menu_first(rows);
 for(int i=start;i<n&&i<start+rows;i++){
  int y=menu_row_y(i,start),text_y=y+2+(height-30)/2;
  BrowserSpan span=round_display()?browser_round_span(b.size.w,header_height()+text_y,27,6):(BrowserSpan){6,b.size.w-12};
  graphics_context_set_fill_color(g,i==selected?(light?GColorCeleste:GColorMidnightGreen):bg());graphics_fill_rect(g,GRect(0,y,b.size.w,height),0,GCornerNone);
  int left=span.x;
  if(screen==HOME&&(!strcmp(ids[i],"resume")||!strcmp(ids[i],"url")||!strcmp(ids[i],"settings"))){draw_row_icon(g,ids[i],left,y,height);left+=23;}
  if(screen==HOME&&!strcmp(ids[i],"url")){BrowserSpan rule=round_display()?browser_round_span(b.size.w,header_height()+y-4,1,6):(BrowserSpan){6,b.size.w-12};graphics_context_set_stroke_color(g,light?GColorLightGray:GColorDarkGray);graphics_draw_line(g,GPoint(rule.x,y-4),GPoint(rule.x+rule.width,y-4));}
  if(span.width>0)graphics_draw_text(g,row_label(i),fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD),GRect(left,text_y,span.width-(left-span.x),27),GTextOverflowModeTrailingEllipsis,GTextAlignmentLeft,NULL);
 }
 if(n==0){BrowserSpan span=round_display()?browser_round_span(b.size.w,header_height()+20,b.size.h-24,8):(BrowserSpan){8,b.size.w-16};graphics_draw_text(g,busy?"Loading...":"No entries",fonts_get_system_font(FONT_KEY_GOTHIC_24),GRect(span.x,20,span.width,b.size.h-24),GTextOverflowModeWordWrap,GTextAlignmentLeft,NULL);}
}
static void draw_home_icon(GContext *g,int x,int y){
 static const GPoint outline[]={{7,19},{6,13},{9,8},{20,4},{21,13},{16,18},{7,19}};
 graphics_context_set_stroke_color(g,GColorWhite);
 for(unsigned i=1;i<ARRAY_LENGTH(outline);i++)graphics_draw_line(g,GPoint(outline[i-1].x+x,outline[i-1].y+y),GPoint(outline[i].x+x,outline[i].y+y));
 graphics_draw_line(g,GPoint(6+x,22+y),GPoint(18+x,7+y));
 graphics_draw_line(g,GPoint(10+x,17+y),GPoint(10+x,12+y));
 graphics_draw_line(g,GPoint(13+x,13+y),GPoint(18+x,13+y));
}
static void draw_chrome(Layer *layer,GContext *g){
 GRect b=layer_get_bounds(layer);graphics_context_set_fill_color(g,bg());graphics_fill_rect(g,b,0,GCornerNone);graphics_context_set_fill_color(g,GColorMidnightGreen);graphics_fill_rect(g,GRect(0,0,b.size.w,header_height()-1),0,GCornerNone);graphics_context_set_text_color(g,GColorWhite);
 char heading[48];const char *h=screen==HOME?"LEAF BROWSER":screen==ACTIONS?"PAGE ACTIONS":screen==LINKS?"LINKS":screen==IMAGES?"IMAGES":screen==IMAGE_VIEW?"IMAGE":screen==SETTINGS?"SETTINGS":screen==BOOKMARKS?"BOOKMARKS":screen==BOOKMARK_RESULTS?"BOOKMARK SEARCH":screen==BOOKMARK_EDIT?"EDIT BOOKMARK":screen==DELETE_CONFIRM?"DELETE BOOKMARK?":screen==REVIEW?(editor.search?"REVIEW SEARCH":"REVIEW TEXT"):screen==ALERT?"NOTICE":screen==LINK_ACTIONS?link_title:title;
 if(screen==KEYBOARD){snprintf(heading,sizeof(heading),"< %s  %d/4  >",keyboard_page<2?(upper?"ABC":"abc"):keyboard_page==2?"123":"Symbols",keyboard_page+1);h=heading;if(selected==19){graphics_context_set_fill_color(g,GColorDarkGray);graphics_fill_rect(g,GRect(0,0,b.size.w,header_height()-1),0,GCornerNone);}}
 bool progress=screen==READING&&has_page;
 if(busy&&!inline_busy())h="Loading...";
 int heading_y=round_display()?26:1;BrowserSpan span=round_display()?browser_round_span(b.size.w,heading_y,24,6):(BrowserSpan){6,b.size.w-12};
 int left=span.x;if(screen==HOME){draw_home_icon(g,left-6,heading_y-1);left+=23;}
 int percent_width=round_display()?44:48;
 graphics_draw_text(g,h,fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD),GRect(left,heading_y,span.width-(left-span.x)-(progress?percent_width+6:0),24),GTextOverflowModeTrailingEllipsis,round_display()&&!progress&&screen!=HOME?GTextAlignmentCenter:GTextAlignmentLeft,NULL);
 if(progress){char percent[8];snprintf(percent,sizeof(percent),"%d%%%s",reader_progress(page,pages,scroll_line,reader.lines,visible()),truncated?"*":"");graphics_draw_text(g,percent,fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD),GRect(span.x+span.width-percent_width,heading_y,percent_width,24),GTextOverflowModeTrailingEllipsis,GTextAlignmentRight,NULL);}
 graphics_context_set_text_color(g,fg());
 if(screen==KEYBOARD&&!busy){const char *keys[]={"Delete","Space","Done"};for(int i=0;i<3;i++){GRect cell=footer_rect(3,i);bool active=selected==16+i;graphics_context_set_fill_color(g,active?(light?GColorCeleste:GColorMidnightGreen):bg());graphics_fill_rect(g,cell,0,GCornerNone);cell.origin.y+=round_display()?-1:5;graphics_draw_text(g,keys[i],fonts_get_system_font(round_display()?FONT_KEY_GOTHIC_14_BOLD:FONT_KEY_GOTHIC_18_BOLD),cell,GTextOverflowModeTrailingEllipsis,GTextAlignmentCenter,NULL);}return;}
 if(screen==REVIEW&&!busy){GRect button=round_display()?footer_rect(1,0):GRect(6,b.size.h-32,b.size.w-12,30);graphics_draw_text(g,keyboard_return==BOOKMARK_EDIT?"Use text":editor.bookmark_search?"Search bookmarks":editor.search?"Search this site":"Open page",fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD),button,GTextOverflowModeTrailingEllipsis,GTextAlignmentCenter,NULL);}
}

static void begin_keyboard(bool name,Screen destination){editor.name=name;snprintf(original,sizeof(original),"%s",editor_text(&editor));editor.cursor=strlen(editor_text(&editor));keyboard_return=destination;keyboard_page=0;upper=false;selected=0;screen=KEYBOARD;notice("Swipe: pages / Hold Select: review");}
static void begin_search(Screen from){memset(&editor,0,sizeof(editor));editor.target=-1;editor.search=true;begin_keyboard(false,from);}
static void begin_bookmark_search(Screen from){memset(&editor,0,sizeof(editor));editor.target=-1;editor.search=true;editor.bookmark_search=true;bookmark_search_return=from;begin_keyboard(false,from);}
static void review_text(void){if(!editor_text(&editor)[0]){show_alert("Enter some text first");return;}snprintf(preview.text,sizeof(preview.text),"%s",editor_text(&editor));round_valid=false;reader_wrap_pixels(&preview,wrap_width(),measure,NULL);preview_scroll=0;screen=REVIEW;notice(keyboard_return==BOOKMARK_EDIT?"Select or tap below: use text / Back: edit":editor.bookmark_search?"Select or tap below: search bookmarks / Back: edit":editor.search?"Select or tap below: search this site / Back: edit":"Select or tap below: open URL / Back: edit");}
static void cancel_editor(void){snprintf(editor_text(&editor),editor.name?NAME_CAP:URL_CAP,"%s",original);screen=keyboard_return;selected=0;notice("Edit cancelled");}
static void keyboard_choose(void){
 if(selected<16){char c=keyboard_key(keyboard_page,selected,upper);if(c=='^')upper=!upper;else if(!editor_insert(&editor,c))show_alert("Text full or unsupported character");}
 else if(selected==16)editor_delete(&editor);
 else if(selected==17){if(!editor_insert(&editor,' '))show_alert("Spaces are available in names and searches");}
 else if(selected==18)review_text();
 else {keyboard_page=(keyboard_page+1)%KEY_PAGES;selected=0;}
 redraw();
}
static void move(int delta){
 if((busy&&!inline_busy())||screen==IMAGE_VIEW)return;
 if(screen==READING){int maximum=max_scroll();if(delta>0&&scroll_line>=maximum&&page+1<pages){show_alert("More text is ready.\nSelect: Continue reading\nBack: Keep reading");continue_alert=true;return;}scroll_line=MAX(0,MIN(maximum,scroll_line+delta));position_changed();snprintf(note,sizeof(note),"Up/Down: scroll");}
 else if(screen==REVIEW){int maximum=MAX(0,(int)preview.lines-visible());if(round_display())maximum=round_layout(&preview,preview_scroll)->at_end?preview_scroll:MAX(0,(int)preview.lines-1);preview_scroll=MAX(0,MIN(maximum,preview_scroll+delta));}
 else {int n=row_count();if(n)selected=(selected+delta+n)%n;}
 redraw();
}
static void up(ClickRecognizerRef r,void *ctx){gesture_cancel(&gesture);move(-1);}
static void down(ClickRecognizerRef r,void *ctx){gesture_cancel(&gesture);move(1);}
static void enter_settings(Screen from){settings_return=from;screen=SETTINGS;selected=0;notice("Select or tap to change settings");}
static bool bookmark_paging(bool manager){if(strcmp(ids[selected],"bprev")&&strcmp(ids[selected],"bnext"))return false;int offset=(manager?bookmark_offset:home_offset)+(!strcmp(ids[selected],"bnext")?24:-24);char choice[16];snprintf(choice,sizeof(choice),"%d",MAX(0,offset));request(manager?"bookmarkList":"home",choice);return true;}
static void link_actions(void){if(!strcmp(ids[selected],"more")||!strcmp(ids[selected],"-"))return;snprintf(link_target,sizeof(link_target),"%.15s",ids[selected]);snprintf(link_title,sizeof(link_title),"%.83s",labels[selected]);link_return=LINKS;link_selected=selected;screen=LINK_ACTIONS;selected=0;redraw();}
static void select_click(ClickRecognizerRef r,void *ctx){
 gesture_cancel(&gesture);if(busy&&!inline_busy())return;
 if(screen==ALERT){bool retry=retry_alert,next=continue_alert;retry_alert=continue_alert=false;screen=alert_return;if(retry)request("retry",NULL);else if(next){char value[12];snprintf(value,sizeof(value),"%d",page+1);request("page",value);}redraw();return;}
 if(screen==IMAGE_VIEW){clear_image();screen=IMAGES;redraw();return;}
 if(screen==KEYBOARD){keyboard_choose();return;}
 if(screen==REVIEW){if(keyboard_return==BOOKMARK_EDIT){screen=BOOKMARK_EDIT;selected=editor.name?0:1;notice("Select Save bookmark when ready");}else if(editor.bookmark_search){snprintf(bookmark_query,sizeof(bookmark_query),"%s",editor.url);request("bookmarkSearch",NULL);}else request(editor.search?"siteSearch":"openUrl",NULL);redraw();return;}
 if(screen==HOME){if(!count)return;if(bookmark_paging(false))return;if(!strcmp(ids[selected],"bookmarkSearch"))begin_bookmark_search(HOME);else if(!strcmp(ids[selected],"settings"))enter_settings(HOME);else if(!strcmp(ids[selected],"url")){memset(&editor,0,sizeof(editor));editor.target=-1;begin_keyboard(false,HOME);}else{has_page=false;if(!strcmp(ids[selected],"resume"))request("resume",NULL);else request("bookmarkOpen",ids[selected]);}}
 else if(screen==SETTINGS){if(selected==0)toggle_theme();else if(selected==1)load_font((font_style+1)%3,font_index);else if(selected==2)load_font(font_style,(font_index+1)%3);else if(selected==3)request("bookmarkList",NULL);else if(selected==4){touch_enabled=!touch_enabled;persist_write_bool(4,touch_enabled);touch_sync();}else if(selected==5){tall_items=!tall_items;persist_write_bool(5,tall_items);}else if(selected==6)request("searchReady",NULL);else toggle_images();redraw();}
 else if(screen==BOOKMARK_RESULTS){if(!count)return;if(!strcmp(ids[selected],"bprev")||!strcmp(ids[selected],"bnext")){char offset[16];snprintf(offset,sizeof(offset),"%d",MAX(0,bookmark_search_offset+(!strcmp(ids[selected],"bnext")?24:-24)));snprintf(editor.url,sizeof(editor.url),"%s",bookmark_query);request("bookmarkSearch",offset);}else{has_page=false;request("bookmarkOpen",ids[selected]);}}
 else if(screen==BOOKMARKS){if(bookmark_paging(true))return;if(!strcmp(ids[selected],"search")){begin_bookmark_search(BOOKMARKS);return;}if(!strcmp(ids[selected],"add")){memset(&editor,0,sizeof(editor));editor.target=-1;editor.revision=bookmark_revision;snprintf(editor.label,NAME_CAP,"New bookmark");screen=BOOKMARK_EDIT;selected=1;notice("Edit name and URL, then Save");}else request("bookmarkGet",ids[selected]);}
 else if(screen==BOOKMARK_EDIT){if(selected<2)begin_keyboard(selected==0,BOOKMARK_EDIT);else{char index[16];snprintf(index,sizeof(index),"%d",editor.target);if(selected==2)request("bookmarkSave",index);else{screen=DELETE_CONFIRM;selected=0;notice("Select Delete to remove this bookmark");}}}
 else if(screen==DELETE_CONFIRM){if(!selected){screen=BOOKMARK_EDIT;selected=3;}else{char index[16];snprintf(index,sizeof(index),"%d",editor.target);request("bookmarkDelete",index);}}
 else if(screen==IMAGES){if(!strcmp(ids[selected],"more")){image_offset+=24;char n[16];snprintf(n,sizeof(n),"%d",image_offset);request("imageList",n);}else if(strcmp(ids[selected],"-"))request("image",ids[selected]);}
 else if(screen==LINK_ACTIONS){request(selected?"bookmarkLink":"link",link_target);}
 else if(screen==READING){screen=ACTIONS;selected=0;notice("Select or tap an action");}
 else if(screen==LINKS){if(!strcmp(ids[selected],"more")){link_offset+=30;char n[16];snprintf(n,sizeof(n),"%d",link_offset);request("links",n);}else if(strcmp(ids[selected],"-"))request("link",ids[selected]);}
 else if(screen==ACTIONS){char choice[16];switch(selected){
  case 0:link_offset=0;request("links","0");break;
  case 1:case 2:{int next=page+(selected==1?1:-1);if(next<0||next>=pages){show_alert("No more text pages in this direction.");break;}snprintf(choice,sizeof(choice),"%d",next);request("page",choice);break;}
  case 3:request("bookmark",NULL);break;
  case 4:request("refresh",NULL);break;
  case 5:request("full",NULL);break;
  case 6:load_font(font_style,(font_index+1)%3);screen=READING;notice("Up/Down: scroll");break;
  case 7:toggle_theme();screen=READING;notice("Up/Down: scroll");break;
  case 8:has_page=false;screen=HOME;request("home",NULL);break;
  case 9:request("searchReady",NULL);break;
  case 10:if(!images_enabled){show_alert("Enable Images in Settings first.");break;}image_offset=0;request("imageList","0");break;
  case 11:enter_settings(READING);break;
  case 12:show_alert("This document reached the content limit. Progress refers to the retained text.");break;
 }}redraw();
}
static void back(ClickRecognizerRef r,void *ctx){
 gesture_cancel(&gesture);
 if(busy&&!inline_busy()){if(!strcmp(op,"image"))clear_image();Screen restore=busy_screen;busy=false;stop_timer();request("cancel",NULL);screen=restore;notice("Cancelled. Your draft is kept.");return;}
 if(screen==ALERT){retry_alert=continue_alert=false;screen=alert_return;}
 else if(screen==HOME)window_stack_pop(true);
 else if(screen==KEYBOARD)cancel_editor();
 else if(screen==REVIEW){screen=KEYBOARD;selected=18;notice("Swipe: pages / Hold Select: review");}
 else if(screen==SETTINGS){screen=settings_return;if(screen==HOME)request("home",NULL);else notice("Up/Down: scroll");}
 else if(screen==BOOKMARK_RESULTS){screen=bookmark_search_return;request(screen==HOME?"home":"bookmarkList",NULL);}
 else if(screen==BOOKMARKS){screen=SETTINGS;selected=3;}
 else if(screen==BOOKMARK_EDIT){screen=BOOKMARKS;request("bookmarkList",NULL);}
 else if(screen==DELETE_CONFIRM){screen=BOOKMARK_EDIT;selected=3;}
 else if(screen==LINK_ACTIONS){screen=link_return;selected=link_selected;}
 else if(screen==IMAGE_VIEW){clear_image();screen=IMAGES;}
 else if(screen==IMAGES){screen=READING;}
 else if(screen==ACTIONS||screen==LINKS){screen=READING;notice("Up/Down: scroll");}
 else request("back",NULL);
 redraw();
}
static void hold_select(ClickRecognizerRef r,void *ctx){if(!busy&&screen==KEYBOARD){review_text();redraw();}else if(!busy&&screen==LINKS)link_actions();}
#if defined(PBL_TOUCH)
static uint32_t now_ms(void){time_t s;uint16_t ms;time_ms(&s,&ms);return (uint32_t)s*1000+ms;}
static void touch(const TouchEvent *e,void *ctx){
 if(!touch_enabled||!touch_service_is_enabled()||e->non_navigational||window_stack_get_top_window()!=window){gesture_cancel(&gesture);return;}
 int x,y;if(!browser_layout_local(viewport,e->x,e->y,&x,&y)||(round_display()&&!browser_round_contains(viewport.width,x,y))){gesture_cancel(&gesture);return;}
 TouchEvent local=*e;local.x=x;local.y=y;e=&local;
 GRect b=layer_get_bounds(chrome);
 if(e->type==TouchEvent_Touchdown){gesture_begin(&gesture,e->x,e->y,b.size.w,b.size.h,now_ms(),false);touch_screen=screen;touch_selected=selected;return;}
 if(touch_screen!=screen){gesture_cancel(&gesture);return;}
 if(e->type==TouchEvent_PositionUpdate){gesture_move(&gesture,e->x,e->y);return;}
 if(e->type!=TouchEvent_Liftoff)return;
 GestureAction a=gesture_end(&gesture,e->x,e->y,now_ms());
 if(busy&&!inline_busy()){if(a==GESTURE_RIGHT)back(NULL,NULL);return;}
 if(screen==KEYBOARD){
  if(a==GESTURE_LEFT||a==GESTURE_UP){keyboard_page=(keyboard_page+1)%KEY_PAGES;selected=0;}
  else if(a==GESTURE_RIGHT||a==GESTURE_DOWN){keyboard_page=(keyboard_page+KEY_PAGES-1)%KEY_PAGES;selected=0;}
  else if(a==GESTURE_TAP||a==GESTURE_HOLD){
   if(e->y<header_height()){keyboard_page=(keyboard_page+(e->x<b.size.w/2?KEY_PAGES-1:1))%KEY_PAGES;selected=0;}
   else if(e->y<(round_display()?78:64)){editor_cursor(&editor,e->x<b.size.w/2?-1:1);}
   else{bool chosen=false;for(int i=0;i<3;i++)if(contains(footer_rect(3,i),e->x,e->y)){selected=16+i;keyboard_choose();chosen=true;break;}if(!chosen)for(int i=0;i<16;i++)if(contains(key_rect(i),e->x,e->y)){selected=i;keyboard_choose();break;}}

  }
 }else if(a==GESTURE_RIGHT)back(NULL,NULL);
 else if(a==GESTURE_UP||a==GESTURE_DOWN){int n=screen==READING||screen==REVIEW?3:2;int delta=a==GESTURE_UP?n:-n;if(screen!=READING&&screen!=REVIEW)delta=MAX(0,MIN(row_count()-1,selected+delta))-selected;move(delta);}
 else if(a==GESTURE_TAP||a==GESTURE_HOLD){
  if(e->y<header_height())back(NULL,NULL);
  else if(screen==READING){
   int y=e->y-header_height(),inline_index=-1;
   const RoundView *view=round_display()?round_layout(&reader,scroll_line):NULL;
   if(view){for(int i=0;i<view->count;i++){const RoundRow *row=&view->rows[i];if(row->image_index>=0&&y>=row->y&&y<row->y+row->height){inline_index=row->image_index;break;}}}
   else if(images_enabled)inline_index=reader_image_at_line(inline_images,inline_count,scroll_line+y/line_height());
   if(inline_index>=0){int id=inline_images[inline_index].id;inline_failed&=~(1u<<id);if(inline_loaded!=id){char choice[12];snprintf(choice,sizeof(choice),"%d",id);request("inlineImage",choice);}return;}
   int at=view?round_view_hit(view,&reader,e->x,y,measure,NULL):reader_hit_offset(&reader,scroll_line,e->x-6,y,layer_get_bounds(body).size.h,line_height(),measure,NULL);
   if(at>=0){char offset[16];snprintf(offset,sizeof(offset),"%d",at);request(a==GESTURE_HOLD?"holdLink":"tapLink",offset);}else select_click(NULL,NULL);
  }
  else if(screen==ALERT||screen==IMAGE_VIEW)select_click(NULL,NULL);
  else if(screen==REVIEW){if(contains(footer_rect(1,0),e->x,e->y))select_click(NULL,NULL);}
  else if(e->y<header_height()+layer_get_bounds(body).size.h){int height=row_height(),rows=layer_get_bounds(body).size.h/height,first=MAX(0,touch_selected-rows+1),y=e->y-header_height(),divider=divider_index();if(divider>=first){int gap=(divider-first)*height;if(y>=gap&&y<gap+8)return;if(y>=gap+8)y-=8;}int row=y/height,index=first+row;if(row<rows&&index<row_count()){selected=index;if(screen==LINKS&&a==GESTURE_HOLD)link_actions();else select_click(NULL,NULL);}}

 }redraw();
}
#endif
static void touch_sync(void){gesture_cancel(&gesture);
#if defined(PBL_TOUCH)
 app_touch_navigation_enable(touch_enabled);
 bool enabled=touch_enabled&&touch_service_is_enabled();if(enabled&&!touch_subscribed){touch_service_subscribe(touch,NULL);touch_subscribed=true;}else if(!enabled&&touch_subscribed){touch_service_unsubscribe();touch_subscribed=false;}
#endif
}
static void clicks(void *ctx){window_single_click_subscribe(BUTTON_ID_SELECT,select_click);window_long_click_subscribe(BUTTON_ID_SELECT,600,hold_select,NULL);window_single_click_subscribe(BUTTON_ID_BACK,back);window_single_repeating_click_subscribe(BUTTON_ID_UP,120,up);window_single_repeating_click_subscribe(BUTTON_ID_DOWN,120,down);}
static void handshake(void *ctx){startup=NULL;if(!ready){request("hello",NULL);startup=app_timer_register(2000,handshake,NULL);}}
static void init(void){
 if(persist_get_size(7)==sizeof(saved_position)){persist_read_data(7,&saved_position,sizeof(saved_position));saved_position.session[39]=0;saved_position.doc[15]=0;}
 font_index=persist_exists(1)?persist_read_int(1):1;if(font_index<0||font_index>2)font_index=1;
 font_style=persist_exists(3)?persist_read_int(3):1;if(font_style<0||font_style>2)font_style=1;
 if(persist_exists(2)){light=persist_read_bool(2);}
 if(persist_exists(4)){touch_enabled=persist_read_bool(4);}
 if(persist_exists(5)){tall_items=persist_read_bool(5);}
 if(persist_exists(6)){images_enabled=persist_read_bool(6);}
 window=window_create();if(!window)return;window_set_background_color(window,bg());window_set_click_config_provider(window,clicks);window_set_touch_bridge_disabled(window,true);
 GRect bounds=layer_get_bounds(window_get_root_layer(window));
#if defined(PBL_ROUND)
 viewport=browser_layout(bounds.size.w,bounds.size.h,true);
#else
 viewport=browser_layout(bounds.size.w,bounds.size.h,false);
#endif
 chrome=layer_create(GRect(viewport.x,viewport.y,viewport.width,viewport.height));body=layer_create(GRect(viewport.x,viewport.y+header_height(),viewport.width,body_height()));if(!chrome||!body||!load_font(font_style,font_index))return;
 layer_set_update_proc(chrome,draw_chrome);layer_add_child(window_get_root_layer(window),chrome);layer_set_update_proc(body,draw_body);layer_add_child(window_get_root_layer(window),body);local_home();
 app_message_register_inbox_received(receive);app_message_register_inbox_dropped(dropped);app_message_register_outbox_failed(out_failed);app_message_open(1024,1024);window_stack_push(window,true);touch_sync();startup=app_timer_register(1000,handshake,NULL);
}
static void deinit(void){if(position_timer){app_timer_cancel(position_timer);position_timer=NULL;}if(has_page)position_dirty=true;checkpoint_position(NULL);if(position_timer){app_timer_cancel(position_timer);position_timer=NULL;}if(inline_timer)app_timer_cancel(inline_timer);clear_image();stop_timer();if(startup)app_timer_cancel(startup);
#if defined(PBL_TOUCH)
 if(touch_subscribed){touch_service_unsubscribe();}
 app_touch_navigation_enable(false);
#endif
 app_message_deregister_callbacks();if(font&&font_owned)fonts_unload_custom_font(font);if(body)layer_destroy(body);if(chrome)layer_destroy(chrome);if(window)window_destroy(window);
}
int main(void){init();app_event_loop();deinit();}
