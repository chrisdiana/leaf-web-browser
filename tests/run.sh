#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
node tests/test.js
node tests/test_settings.js
node tests/test_files.js
node tests/test_images.js
node tests/test_webp.js
task_tmp=$(mktemp -d /tmp/text-browser-tests.XXXXXX)
trap 'rm -rf "$task_tmp"' EXIT HUP INT TERM
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g tests/test_reader.c src/c/reader.c -o "$task_tmp/reader"
"$task_tmp/reader"
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g tests/test_input.c src/c/editor.c src/c/reader.c src/c/gesture.c -o "$task_tmp/input"
"$task_tmp/input"

cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g tests/test_image_transfer.c src/c/image_transfer.c -o "$task_tmp/image"
"$task_tmp/image"

cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g tests/test_layout.c src/c/layout.c -o "$task_tmp/layout"
"$task_tmp/layout"

cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g tests/test_round_reader.c src/c/round_reader.c src/c/layout.c src/c/reader.c -o "$task_tmp/round"
"$task_tmp/round"
