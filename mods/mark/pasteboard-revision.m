#import <AppKit/AppKit.h>
#include <stdio.h>

int main(void) {
    @autoreleasepool {
        printf("%ld\n", (long)[NSPasteboard generalPasteboard].changeCount);
    }
    return 0;
}
