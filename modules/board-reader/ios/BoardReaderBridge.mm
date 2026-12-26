#import "BoardReaderBridge.h"

#include "../cpp/board_reader.h"

NSString *SaffReadBoard(const uint8_t *rgba, NSInteger width, NSInteger height, NSInteger stride) {
  const std::string json = saff::read_board(rgba, (int)width, (int)height, (int)stride);
  return [NSString stringWithUTF8String:json.c_str()] ?: @"{\"found\":false}";
}
