#include "../src/c/editor.h"
#include "../src/c/reader.h"
#include "../src/c/gesture.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>
static int width(const char *s,void *ctx){(void)ctx;int n=0;for(;*s;s++)n+=*s=='W'?12:*s=='i'?3:6;return n;}
int main(void){
 Editor search={0};search.search=true;assert(editor_insert(&search,'m'));assert(editor_insert(&search,' '));assert(editor_insert(&search,'n'));assert(strcmp(search.url,"m n")==0);search.search=false;assert(!editor_insert(&search,' '));
 Editor e={0};assert(editor_insert(&e,'h'));assert(editor_insert(&e,'i'));editor_cursor(&e,-1);assert(editor_insert(&e,'!'));assert(strcmp(e.url,"h!i")==0);editor_delete(&e);assert(strcmp(e.url,"hi")==0);assert(!editor_insert(&e,' '));e.name=true;e.cursor=0;assert(editor_insert(&e,'A'));assert(editor_insert(&e,' '));assert(strcmp(e.label,"A ")==0);
 for(int i=0;i<100;i++)editor_insert(&e,'x');assert(strlen(e.label)==NAME_CAP-1);e.name=false;e.cursor=strlen(e.url);for(int i=0;i<1000;i++)editor_insert(&e,'x');assert(strlen(e.url)==URL_CAP-1);assert(!editor_insert(&e,'y'));
 for(int p=0;p<KEY_PAGES;p++)for(int i=0;i<KEY_COUNT;i++)assert(keyboard_key(p,i,false));assert(keyboard_key(0,0,true)=='A');assert(keyboard_key(1,15,false)=='^');assert(!keyboard_key(-1,0,false));
 Reader r={0};strcpy(r.text,"WWWW iiii WWWW\ncode 123");reader_wrap_pixels(&r,30,width,NULL);for(int i=0;i<r.lines;i++){size_t a=r.starts[i],b=i+1<r.lines?r.starts[i+1]:strlen(r.text);while(b>a&&(r.text[b-1]==' '||r.text[b-1]=='\n'))b--;char line[64];memcpy(line,r.text+a,b-a);line[b-a]=0;assert(width(line,NULL)<=30);}
 memset(r.text,'W',TEXT_CAP-1);r.text[TEXT_CAP-1]=0;reader_wrap_pixels(&r,1,width,NULL);assert(r.lines==TEXT_CAP-1);
 // Tap geometry must follow proportional glyph widths, wrapped lines, and scrolling.
 strcpy(r.text,"Wi link [1]\nNext [2]");reader_wrap_pixels(&r,200,width,NULL);
 assert(reader_hit_offset(&r,0,0,0,80,20,width,NULL)==0);
 assert(reader_hit_offset(&r,0,11,5,80,20,width,NULL)==0);
 assert(reader_hit_offset(&r,0,12,5,80,20,width,NULL)==1);
 assert(reader_hit_offset(&r,0,21,5,80,20,width,NULL)==3);
 assert(reader_hit_offset(&r,0,0,21,80,20,width,NULL)==12);
 assert(reader_hit_offset(&r,1,0,0,80,20,width,NULL)==12);
 assert(reader_hit_offset(&r,0,190,0,80,20,width,NULL)==-1);
 assert(reader_hit_offset(&r,0,-1,0,80,20,width,NULL)==-1);
 assert(reader_hit_offset(&r,0,0,60,80,20,width,NULL)==-1);
 assert(reader_hit_offset(&r,0,0,79,79,20,width,NULL)==-1);
 Gesture g;gesture_begin(&g,100,100,200,228,0,false);assert(gesture_end(&g,100,101,40)==GESTURE_TAP);gesture_begin(&g,100,160,200,228,0,false);gesture_move(&g,100,80);assert(gesture_end(&g,100,60,100)==GESTURE_UP);gesture_begin(&g,150,100,200,228,0,false);assert(gesture_end(&g,30,100,100)==GESTURE_LEFT);gesture_begin(&g,100,100,200,228,0,false);gesture_cancel(&g);assert(gesture_end(&g,100,100,100)==GESTURE_NONE);
 puts("PASS keyboard editing, limits, proportional wrapping and touch gesture classification");
}
