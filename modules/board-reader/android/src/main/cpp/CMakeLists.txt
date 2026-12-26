cmake_minimum_required(VERSION 3.18)
project(boardreader CXX)

# The reader in cpp/ is shared with iOS.
set(SHARED_DIR ${CMAKE_CURRENT_SOURCE_DIR}/../../../../cpp)
file(GLOB SHARED_SOURCES CONFIGURE_DEPENDS ${SHARED_DIR}/*.cpp)
add_library(boardreader SHARED jni.cpp ${SHARED_SOURCES})
target_include_directories(boardreader PRIVATE ${SHARED_DIR})
target_link_libraries(boardreader jnigraphics)
