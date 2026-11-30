cmake_minimum_required(VERSION 3.22)
project(fairbill_orchestrator LANGUAGES C CXX)

if(NOT ANDROID_ABI STREQUAL "arm64-v8a")
  return()
endif()

include(FetchContent)
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(GGML_NATIVE OFF CACHE BOOL "" FORCE)
set(GGML_OPENMP OFF CACHE BOOL "" FORCE)
set(GGML_LLAMAFILE OFF CACHE BOOL "" FORCE)
set(GGML_CPU_KLEIDIAI OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_COMMON OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TOOLS OFF CACHE BOOL "" FORCE)
set(LLAMA_OPENSSL OFF CACHE BOOL "" FORCE)
FetchContent_Declare(llama_cpp
  URL https://codeload.github.com/ggml-org/llama.cpp/tar.gz/refs/tags/b12864
  URL_HASH SHA256=19af238b6d7e8d78b35c58b52f4c085e51155607d358eb0fefa6763de7e6c212)
FetchContent_MakeAvailable(llama_cpp)

add_library(fairbill_orchestrator SHARED orchestrator.cpp)
target_compile_features(fairbill_orchestrator PRIVATE cxx_std_17)
target_link_libraries(fairbill_orchestrator PRIVATE llama)
