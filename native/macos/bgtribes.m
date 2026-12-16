// bgtribes.m — macOS helper: kiolvassa a Hearthstone memoriajabol a lobby elerheto torzseit.
// Kulon processz, hogy a memoriaolvasas entitlementjei csak erre a helperre kelljenek, es egy
// beragadt HearthMirror ne vigye magaval a fo alkalmazast. Forditas/alairas: build.sh
//
// Hasznalat: bgtribes [pid]          -> a lobby torzsei (csak jatek kozben)
//            bgtribes rating [pid]   -> a BG rating (MMR), menuben is
// Kimenet: egyetlen JSON sor a stdout-ra (a HearthMirror NSLog uzenetei stderr-re mennek).
//   siker:  {"ok":true,"tribes":["24","18",...],"unavailable":[...],"battleTag":"..."}
//           {"ok":true,"rating":6543,"duosRating":4321}
//   hiba:   {"ok":false,"error":"..."}

#import <Foundation/Foundation.h>
#import <objc/runtime.h>
#import <objc/message.h>
#include <dlfcn.h>

// A kesz HearthMirror framework (nem forditunk sajatot). Elsodleges a helper melle csomagolt
// peldany (update-hearthmirror.sh tolti le a GitHubrol); ha az nincs vagy nem toltheto be,
// a telepitett HSTrackere.
static NSString *const kInstalledFrameworkPath =
    @"/Applications/HSTracker.app/Contents/Frameworks/HearthMirror.framework/HearthMirror";

static NSString *bundledFrameworkPath(void) {
    NSString *dir = [NSBundle.mainBundle.executablePath stringByDeletingLastPathComponent];
    return [dir stringByAppendingPathComponent:@"hearthmirror/HearthMirror.framework/HearthMirror"];
}

// Az elso betoltheto framework; ha egyik sem, a hibauzenetek.
static NSString *loadFramework(void) {
    NSMutableArray<NSString *> *errors = [NSMutableArray array];
    for (NSString *path in @[ bundledFrameworkPath(), kInstalledFrameworkPath ]) {
        if (![NSFileManager.defaultManager fileExistsAtPath:path]) continue;
        if (dlopen(path.UTF8String, RTLD_NOW)) return nil;
        [errors addObject:[NSString stringWithFormat:@"%s", dlerror()]];
    }
    return errors.count ? [errors componentsJoinedByString:@" | "] : @"framework_missing";
}

static id msgSend0(id target, const char *sel) {
    return ((id (*)(id, SEL))objc_msgSend)(target, sel_registerName(sel));
}

// Egy sor JSON a stdout-ra, majd kilepes.
static int emit(NSDictionary *obj, int code) {
    NSData *d = [NSJSONSerialization dataWithJSONObject:obj options:0 error:nil];
    fwrite(d.bytes, 1, d.length, stdout);
    fputc('\n', stdout);
    fflush(stdout);
    return code;
}

static int fail(NSString *reason) {
    return emit(@{ @"ok": @NO, @"error": reason ?: @"unknown" }, 1);
}

// A HS futo peldanyanak pid-je (argumentumbol vagy pgrep-pel).
static pid_t findHearthstonePid(const char *pidArg) {
    if (pidArg) return (pid_t)atoi(pidArg);
    @try {
        NSTask *t = [[NSTask alloc] init];
        t.launchPath = @"/usr/bin/pgrep";
        t.arguments = @[ @"-x", @"Hearthstone" ];
        NSPipe *p = [NSPipe pipe];
        t.standardOutput = p;
        t.standardError = [NSPipe pipe];
        [t launch];
        NSData *d = [p.fileHandleForReading readDataToEndOfFile];
        [t waitUntilExit];
        NSString *s = [[NSString alloc] initWithData:d encoding:NSUTF8StringEncoding];
        return (pid_t)[s intValue];
    } @catch (NSException *e) {
        return 0;
    }
}

// NSArray<NSNumber*> -> NSArray<NSString*>: a LobbyInfo.tribes stringeket var
static NSArray<NSString *> *numbersToStrings(NSArray *arr) {
    NSMutableArray<NSString *> *out = [NSMutableArray arrayWithCapacity:arr.count];
    for (id v in arr) {
        if (![v respondsToSelector:@selector(longValue)]) continue;
        [out addObject:[NSString stringWithFormat:@"%ld", (long)[v longValue]]];
    }
    return out;
}

// a BG rating a NetCache-bol: menuben is olvashato, nem kell hozza futo meccs
static int emitRating(id mirror) {
    id info = msgSend0(mirror, "getBattlegroundsRatingInfo");
    if (!info) return fail(@"no_rating");
    id rating = msgSend0(info, "rating");
    if (![rating isKindOfClass:[NSNumber class]]) return fail(@"no_rating");
    NSMutableDictionary *out = [@{ @"ok": @YES, @"rating": rating } mutableCopy];
    id duos = msgSend0(info, "duosRating");
    if ([duos isKindOfClass:[NSNumber class]]) out[@"duosRating"] = duos;
    return emit(out, 0);
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        BOOL ratingMode = argc > 1 && strcmp(argv[1], "rating") == 0;
        int pidIdx = ratingMode ? 2 : 1;
        pid_t pid = findHearthstonePid(argc > pidIdx ? argv[pidIdx] : NULL);
        if (pid <= 0) return fail(@"hearthstone_not_running");

        NSString *loadError = loadFramework();
        if (loadError) return fail([@"dlopen_failed: " stringByAppendingString:loadError]);

        Class cls = objc_getClass("HearthMirror");
        if (!cls) return fail(@"hearthmirror_class_missing");

        // blocking = NO: sosem varunk hataridotlenul, a hivo oldal dontse el, mikor probal ujra.
        id mirror = ((id (*)(id, SEL))objc_msgSend)(cls, sel_registerName("alloc"));
        mirror = ((id (*)(id, SEL, pid_t, BOOL))objc_msgSend)(
            mirror, sel_registerName("initWithPID:withBlocking:"), pid, NO);
        if (!mirror) return fail(@"mirror_init_failed");
        if (ratingMode) return emitRating(mirror);

        NSArray *avail = msgSend0(mirror, "getAvailableBattlegroundsRaces");
        if (![avail isKindOfClass:[NSArray class]] || avail.count == 0) {
            // Ez a NORMALIS allapot fomenuben: a GameState csak jatek kozben letezik.
            return fail(@"no_gamestate");
        }

        NSArray *unavail = msgSend0(mirror, "getUnavailableBattlegroundsRaces");
        id battleTag = msgSend0(mirror, "getBattleTag");

        NSMutableDictionary *out = [@{
            @"ok": @YES,
            @"tribes": numbersToStrings(avail),
        } mutableCopy];
        if ([unavail isKindOfClass:[NSArray class]]) {
            out[@"unavailable"] = numbersToStrings(unavail);
        }
        if ([battleTag isKindOfClass:[NSString class]]) {
            out[@"battleTag"] = battleTag;
        }
        return emit(out, 0);
    }
}
