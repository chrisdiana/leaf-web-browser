#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#define TEXT_CAP 2801
#define WIRE_CAP 3501
#define MENU_CAP 32
// All document memory on the watch is bounded, independent of website size.
typedef struct { char text[TEXT_CAP]; uint16_t starts[TEXT_CAP]; uint16_t lines; } Reader;
#define READER_IMAGES 32
typedef struct { uint16_t start,end,line,rows; uint8_t id; } ReaderImage;
bool reader_layout_images(Reader *r,ReaderImage *images,int count,int image_height,int line_height);
int reader_image_at_line(const ReaderImage *images,int count,int line);
void reader_wrap(Reader *r, int columns);
bool transfer_append(char *buffer, int *received, int *expected, int offset, int total, const char *data, size_t length);
typedef int (*ReaderMeasure)(const char *text, void *context);
void reader_wrap_pixels(Reader *r,int width,ReaderMeasure measure,void *context);

int reader_progress(int page,int pages,int scroll,int lines,int visible);
// Coordinates are relative to the rendered text origin; returns a page-text offset.
int reader_hit_offset(const Reader *r,int scroll,int x,int y,int height,int line_height,ReaderMeasure measure,void *context);
