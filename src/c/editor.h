#pragma once
#include <stdbool.h>
#include <stddef.h>
#define URL_CAP 385
#define NAME_CAP 61
#define KEY_PAGES 4
#define KEY_COUNT 16
typedef struct { char url[URL_CAP],label[NAME_CAP]; size_t cursor; bool name,search,bookmark_search; int target,revision; } Editor;
char *editor_text(Editor *e);
bool editor_insert(Editor *e,char c);
void editor_delete(Editor *e);
void editor_cursor(Editor *e,int delta);
char keyboard_key(int page,int index,bool upper);
