#include "reader.h"
#include <string.h>
void reader_wrap(Reader *r,int columns){
 if(columns<1)columns=1;
 size_t len=strlen(r->text),pos=0;r->lines=0;
 do{
  r->starts[r->lines++]=(uint16_t)pos;
  size_t end=pos,space=pos;
  while(end<len&&r->text[end]!='\n'&&end-pos<(size_t)columns){if(r->text[end]==' ')space=end;end++;}
  if(end<len&&r->text[end]=='\n')end++;
  else if(end<len&&space>pos&&r->text[end]!=' ')end=space+1;
  if(end<=pos)end=pos+1;
  pos=end;
 }while(pos<len&&r->lines<TEXT_CAP);
}
bool transfer_append(char *b,int *received,int *expected,int offset,int total,const char *data,size_t n){
 if(total<=0||total>=WIRE_CAP||offset<0||offset!=*received||n==0||n>180||offset>total||(size_t)(total-offset)<n||(*expected&&*expected!=total))return false;
 *expected=total;memcpy(b+offset,data,n);*received+=(int)n;b[*received]=0;return true;
}
void reader_wrap_pixels(Reader *r,int width,ReaderMeasure measure,void *context){
 size_t len=strlen(r->text),pos=0;r->lines=0;
 do{
  r->starts[r->lines++]=(uint16_t)pos;
  size_t end=pos,space=pos;char candidate[64];
  while(end<len&&r->text[end]!='\n'&&end-pos<sizeof(candidate)-1){
   size_t n=end-pos+1;memcpy(candidate,r->text+pos,n);candidate[n]=0;
   if(n>1&&measure(candidate,context)>width)break;
   if(r->text[end]==' ')space=end;
   end++;
  }
  if(end<len&&r->text[end]=='\n')end++;
  else if(end<len&&r->text[end]==' ')end++;
  else if(end<len&&space>pos)end=space+1;
  if(end<=pos)end=pos+1;
  pos=end;
 }while(pos<len&&r->lines<TEXT_CAP);
}
bool reader_layout_images(Reader *r,ReaderImage *images,int count,int image_height,int line_height){
 if(count<0||count>READER_IMAGES||line_height<1||image_height<1)return false;
 int rows=(image_height+line_height-1)/line_height,planned=r->lines;size_t len=strlen(r->text);
 for(int i=0;i<count;i++){
  ReaderImage *im=&images[i];if(im->id>=READER_IMAGES||im->start>=im->end||im->end>len||(i&&im->start<images[i-1].end))return false;
  int a=0;while(a<r->lines&&r->starts[a]<im->start)a++;int b=a;while(b<r->lines&&r->starts[b]<im->end)b++;
  if(a>=r->lines||r->starts[a]!=im->start||(b<r->lines&&r->starts[b]!=im->end))return false;
  planned+=rows-(b-a);if(planned<1||planned>TEXT_CAP)return false;
 }
 for(int i=count-1;i>=0;i--){
  ReaderImage *im=&images[i];int a=0;while(a<r->lines&&r->starts[a]<im->start)a++;int b=a;while(b<r->lines&&r->starts[b]<im->end)b++;
  memmove(r->starts+a+rows,r->starts+b,(r->lines-b)*sizeof(r->starts[0]));
  for(int j=0;j<rows;j++)r->starts[a+j]=im->start;
  r->lines=(uint16_t)((int)r->lines+rows-(b-a));im->rows=(uint16_t)rows;
 }
 for(int i=0;i<count;i++){int line=0;while(line<r->lines&&r->starts[line]<images[i].start)line++;images[i].line=(uint16_t)line;}
 return true;
}
int reader_image_at_line(const ReaderImage *images,int count,int line){
 for(int i=0;i<count;i++)if(line>=images[i].line&&line<images[i].line+images[i].rows)return i;
 return -1;
}

int reader_progress(int page,int pages,int scroll,int lines,int visible){
 if(pages<1)return 0;
 if(page<0)page=0;
 if(page>=pages)page=pages-1;
 int maximum=lines-visible,local=100;
 if(maximum>0){if(scroll<0)scroll=0;if(scroll>maximum)scroll=maximum;local=scroll*100/maximum;}
 return (page*100+local)/pages;
}
int reader_hit_offset(const Reader *r,int scroll,int x,int y,int height,int line_height,ReaderMeasure measure,void *context){
 if(x<0||y<0||y>=height||line_height<1||scroll<0||y/line_height>=height/line_height)return -1;
 int line=scroll+y/line_height;if(line>=r->lines)return -1;
 size_t start=r->starts[line],end=line+1<r->lines?r->starts[line+1]:strlen(r->text);
 while(end>start&&(r->text[end-1]=='\n'||r->text[end-1]==' '))end--;
 char prefix[64];size_t count=end-start;if(count>sizeof(prefix)-1)count=sizeof(prefix)-1;
 for(size_t i=0;i<count;i++){prefix[i]=r->text[start+i];prefix[i+1]=0;if(x<measure(prefix,context))return (int)(start+i);}
 return -1;
}
