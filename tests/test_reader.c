#include "../src/c/reader.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>
int main(void){
 Reader mixed={0};strcpy(mixed.text,"Before\n[Image 1]\nBetween\n[Image 2]\nAfter\n");reader_wrap(&mixed,40);
 ReaderImage images[2]={{.start=7,.end=17,.id=0},{.start=25,.end=35,.id=1}};
 assert(reader_layout_images(&mixed,images,2,140,20));assert(mixed.lines==17);assert(images[0].line==1&&images[0].rows==7);assert(images[1].line==9);
 assert(reader_image_at_line(images,2,0)==-1);assert(reader_image_at_line(images,2,1)==0);assert(reader_image_at_line(images,2,7)==0);assert(reader_image_at_line(images,2,8)==-1);assert(reader_image_at_line(images,2,15)==1);assert(reader_image_at_line(images,2,16)==-1);
 assert(mixed.starts[8]==17&&mixed.starts[16]==35);assert(!strcmp(mixed.text+mixed.starts[16],"After\n"));
 reader_wrap(&mixed,40);images[0].start=8;assert(!reader_layout_images(&mixed,images,2,140,20));
 reader_wrap(&mixed,40);images[0].start=7;images[1].start=10;assert(!reader_layout_images(&mixed,images,2,140,20));
 assert(reader_progress(0,4,0,100,10)==0);assert(reader_progress(0,4,90,100,10)==25);assert(reader_progress(1,4,0,100,10)==25);assert(reader_progress(3,4,90,100,10)==100);assert(reader_progress(0,1,0,5,10)==100);assert(reader_progress(0,0,0,0,0)==0);
 Reader r={0};strcpy(r.text,"hello world\n\nlonglonglonglong\nend");reader_wrap(&r,6);assert(r.lines==7);for(int i=1;i<r.lines;i++)assert(r.starts[i]>r.starts[i-1]);
 memset(r.text,'x',TEXT_CAP-1);r.text[TEXT_CAP-1]=0;reader_wrap(&r,1);assert(r.lines==TEXT_CAP-1);
 memset(r.text,'\n',TEXT_CAP-1);reader_wrap(&r,23);assert(r.lines==TEXT_CAP-1);
 char buf[WIRE_CAP];int got=0,total=0;assert(!transfer_append(buf,&got,&total,-1,10,"hi",2));assert(transfer_append(buf,&got,&total,0,4,"hi",2));assert(!transfer_append(buf,&got,&total,0,4,"hi",2));assert(!transfer_append(buf,&got,&total,2,5,"hi",2));assert(transfer_append(buf,&got,&total,2,4,"!!",2));assert(strcmp(buf,"hi!!")==0);assert(!transfer_append(buf,&got,&total,4,WIRE_CAP,"x",1));puts("PASS native reader bounds and transfer assembly");
}
