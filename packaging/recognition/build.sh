#!/bin/bash
# Run from the repository root with Emscripten 4.0.10, CMake and Ninja.
set -euo pipefail
mkdir -p build/recognition
cp packaging/recognition/match.cpp build/recognition/
cd build/recognition
if [ ! -d whisper ]; then
  git clone --depth 1 --branch v1.7.6 https://github.com/ggml-org/whisper.cpp.git whisper
fi
# Single-threaded inference in a disposable worker also works in a file webview.
sed -i '/set(CMAKE_C.*_FLAGS .* -pthread")/d' whisper/CMakeLists.txt
emcmake cmake -B out -S whisper -G Ninja -DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=OFF -DGGML_OPENMP=OFF -DGGML_NATIVE=OFF -DEMSCRIPTEN_SYSTEM_PROCESSOR=wasm32 -DCMAKE_C_FLAGS=-msimd128 -DCMAKE_CXX_FLAGS=-msimd128
cmake --build out -j2
em++ match.cpp -Iwhisper/include -Iwhisper/ggml/include out/src/libwhisper.a out/ggml/src/lib{ggml,ggml-cpu,ggml-base}.a -O2 -msimd128 -sMODULARIZE -sEXPORT_NAME=createRecognizer -sSINGLE_FILE -sALLOW_MEMORY_GROWTH -sSTACK_SIZE=5242880 -sEXPORTED_FUNCTIONS=_malloc -sEXPORTED_RUNTIME_METHODS=HEAPU8 -sENVIRONMENT=worker -sDYNAMIC_EXECUTION=0 -o engine.js
sed 's/[ \t]*$//' engine.js >../../public/vendor/recognizer.js
