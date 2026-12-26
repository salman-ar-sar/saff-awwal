#include <android/bitmap.h>
#include <jni.h>

#include <string>

#include "board_reader.h"

/** The bitmap is ARGB_8888, which is R, G, B, A in memory. Null when its pixels cannot be reached. */
extern "C" JNIEXPORT jstring JNICALL
Java_com_saffawwal_boardreader_BoardReaderModule_readBoard(JNIEnv *env, jobject, jobject bitmap) {
  AndroidBitmapInfo info;
  void *pixels = nullptr;
  if (AndroidBitmap_getInfo(env, bitmap, &info) != ANDROID_BITMAP_RESULT_SUCCESS || info.format != ANDROID_BITMAP_FORMAT_RGBA_8888 ||
      AndroidBitmap_lockPixels(env, bitmap, &pixels) != ANDROID_BITMAP_RESULT_SUCCESS) {
    return nullptr;
  }
  const std::string json = saff::read_board(static_cast<const uint8_t *>(pixels), static_cast<int>(info.width),
                                            static_cast<int>(info.height), static_cast<int>(info.stride));
  AndroidBitmap_unlockPixels(env, bitmap);
  return env->NewStringUTF(json.c_str());
}
