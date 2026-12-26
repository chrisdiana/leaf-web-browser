#include "image_transfer.h"
static int digit(char c){return c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:-1;}
bool image_dimensions(int width,int height,int total){return width>0&&height>0&&width<=IMAGE_SIDE&&height<=IMAGE_SIDE&&total==width*height;}
bool image_append(uint8_t *pixels,size_t capacity,int stride,int width,int height,int *received,int offset,int total,const char *hex,size_t length){
 if(!pixels||!received||!hex||!image_dimensions(width,height,total)||stride<width||capacity<(size_t)stride*height||offset<0||offset!=*received||length==0||length%2||length/2>(size_t)(total-offset)||offset>total)return false;
 for(size_t i=0;i<length;i+=2){int a=digit(hex[i]),b=digit(hex[i+1]);if(a<12||b<0)return false;}
 for(size_t i=0;i<length;i+=2){int at=offset+(int)(i/2);pixels[(at/width)*stride+at%width]=(uint8_t)((digit(hex[i])<<4)|digit(hex[i+1]));}
 *received+=(int)(length/2);return true;
}
