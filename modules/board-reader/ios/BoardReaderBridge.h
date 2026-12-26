#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/** RGBA pixels, already the right way up. Returns the reader's JSON. */
FOUNDATION_EXPORT NSString *SaffReadBoard(const uint8_t *rgba, NSInteger width, NSInteger height, NSInteger stride);

NS_ASSUME_NONNULL_END
