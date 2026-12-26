#include "../src/c/image_transfer.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>
int main(void){
 uint8_t pixels[16];memset(pixels,0,sizeof(pixels));int received=0;
 assert(image_append(pixels,sizeof(pixels),4,3,2,&received,0,6,"c0c1c2",6));assert(received==3);assert(pixels[0]==192&&pixels[2]==194&&pixels[3]==0);
 assert(image_append(pixels,sizeof(pixels),4,3,2,&received,3,6,"fdf eff",0)==false);
 assert(image_append(pixels,sizeof(pixels),4,3,2,&received,3,6,"fdfeff",6));assert(received==6&&pixels[4]==253&&pixels[6]==255);
 uint8_t old[16];memcpy(old,pixels,sizeof(old));received=0;
 const char *bad[]={"c0zz","c0a0","c0c","c0c1c2c3c4c5c6"};
 for(unsigned i=0;i<sizeof(bad)/sizeof(bad[0]);i++){assert(!image_append(pixels,sizeof(pixels),4,3,2,&received,0,6,bad[i],strlen(bad[i])));assert(received==0);assert(!memcmp(old,pixels,sizeof(old)));}
 assert(!image_append(pixels,sizeof(pixels),4,3,2,&received,1,6,"c0",2));
 assert(!image_append(pixels,sizeof(pixels),4,3,2,&received,0,7,"c0",2));
 assert(!image_append(pixels,3,4,3,2,&received,0,6,"c0",2));
 assert(!image_dimensions(113,1,113));assert(!image_dimensions(1,0,0));assert(image_dimensions(112,112,IMAGE_PIXELS));
 puts("PASS image dimensions, row stride, strict color/hex validation, offsets, bounds and atomic failure");
}
