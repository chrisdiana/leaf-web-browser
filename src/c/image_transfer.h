#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#define IMAGE_SIDE 112
#define IMAGE_PIXELS (IMAGE_SIDE*IMAGE_SIDE)
bool image_dimensions(int width,int height,int total);
bool image_append(uint8_t *pixels,size_t capacity,int stride,int width,int height,int *received,int offset,int total,const char *hex,size_t length);
