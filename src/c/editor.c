#include "editor.h"
#include <string.h>
char *editor_text(Editor *e){return e->name?e->label:e->url;}
bool editor_insert(Editor *e,char c){char *s=editor_text(e);size_t n=strlen(s),cap=e->name?NAME_CAP:URL_CAP;if(c<32||c>126||(!e->name&&!e->search&&c==' ')||n+1>=cap)return false;if(e->cursor>n)e->cursor=n;memmove(s+e->cursor+1,s+e->cursor,n-e->cursor+1);s[e->cursor++]=c;return true;}
void editor_delete(Editor *e){char *s=editor_text(e);size_t n=strlen(s);if(e->cursor>n)e->cursor=n;if(e->cursor){memmove(s+e->cursor-1,s+e->cursor,n-e->cursor+1);e->cursor--;}}
void editor_cursor(Editor *e,int delta){size_t n=strlen(editor_text(e));if(delta<0){if(e->cursor)e->cursor--;}else if(e->cursor<n)e->cursor++;}
char keyboard_key(int page,int index,bool upper){static const char *keys[]={"abcdefghijklmnop","qrstuvwxyz./:-_^","0123456789./:-_@","?&=#%+~!$(),;[]{}"};if(page<0||page>=KEY_PAGES||index<0||index>=KEY_COUNT)return 0;char c=keys[page][index];if(upper&&c>='a'&&c<='z')c-='a'-'A';return c;}
