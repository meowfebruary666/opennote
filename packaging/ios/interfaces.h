// Minimal public API declarations for arm64 cross-compilation without an SDK.
typedef _Bool BOOL;
typedef struct { double x, y, width, height; } CGRect;
@class NSURL, UIScene, UIWindowScene, UISceneSession, UISceneConnectionOptions;
@class UIApplication, NSDictionary, NSString;
__attribute__((objc_root_class))
// Match the arm64 NSObject header. Omitting isa puts synthesized fields
// inside the runtime's class pointer when Clang folds their offsets.
@interface NSObject {
@private
    Class isa;
}
+ (instancetype)alloc;
- (instancetype)init;
@end
@protocol UIApplicationDelegate
@end
@protocol UIWindowSceneDelegate
@end
@protocol WKNavigationDelegate
@end
@interface NSBundle : NSObject
+ (instancetype)mainBundle;
- (NSURL *)URLForResource:(NSString *)name withExtension:(NSString *)type;
@end
@interface UIView : NSObject
- (CGRect)bounds;
@end
@interface UIViewController : NSObject
@property(nonatomic,strong) UIView *view;
@end
@interface UIWindow : UIView
- (instancetype)initWithWindowScene:(UIWindowScene *)scene;
@property(nonatomic,strong) UIViewController *rootViewController;
- (void)makeKeyAndVisible;
@end
@interface WKWebViewConfiguration : NSObject
@property(nonatomic) unsigned long mediaTypesRequiringUserActionForPlayback;
@end
@interface WKWebView : UIView
- (instancetype)initWithFrame:(CGRect)frame configuration:(WKWebViewConfiguration *)config;
@property(nonatomic,weak) id<WKNavigationDelegate> navigationDelegate;
- (id)loadFileURL:(NSURL *)url allowingReadAccessToURL:(NSURL *)accessURL;
- (id)loadHTMLString:(NSString *)page baseURL:(id)url;
@end
extern int UIApplicationMain(int, char **, NSString *, NSString *);
@class NSData, NSURLResponse, NSError, NSURLSessionDataTask, WKScriptMessage, WKContentWorld;
@interface NSString : NSObject
@property(readonly) unsigned long length;
- (BOOL)hasSuffix:(NSString *)value;
- (NSString *)substringFromIndex:(unsigned long)index;
- (unsigned short)characterAtIndex:(unsigned long)index;
- (BOOL)hasPrefix:(NSString *)value;
- (NSString *)stringByAppendingString:(NSString *)value;
- (instancetype)initWithData:(NSData *)data encoding:(unsigned long)encoding;
@end
@interface NSURL : NSObject
+ (instancetype)URLWithString:(NSString *)string;
- (NSURL *)URLByDeletingLastPathComponent;
@end
@interface NSData : NSObject
@property(readonly) unsigned long length;
@end
@interface NSURLSessionDataTask : NSObject
- (void)resume;
@end
@interface NSURLSession : NSObject
+ (instancetype)sharedSession;
- (NSURLSessionDataTask *)dataTaskWithURL:(NSURL *)url completionHandler:(void (^)(NSData *, NSURLResponse *, NSError *))completion;
@end
@interface NSOperationQueue : NSObject
+ (instancetype)mainQueue;
- (void)addOperationWithBlock:(void (^)(void))block;
@end
@interface WKContentWorld : NSObject
+ (instancetype)pageWorld;
@end
@protocol WKScriptMessageHandlerWithReply
@end
@interface WKUserContentController : NSObject
- (void)addScriptMessageHandlerWithReply:(id)handler contentWorld:(WKContentWorld *)world name:(NSString *)name;
@end
@interface WKScriptMessage : NSObject
@property(readonly) id body;
@end
@interface WKWebViewConfiguration (Opennote)
@property(readonly) WKUserContentController *userContentController;
@end
@interface NSObject (Types)
+ (Class)class;
- (BOOL)isKindOfClass:(Class)c;
@end
#define NSUTF8StringEncoding 4
typedef long WKNavigationActionPolicy;
enum { WKNavigationActionPolicyCancel=0, WKNavigationActionPolicyAllow=1 };
@interface NSURLResponse : NSObject
@property(readonly) NSURL *URL;
@end
@interface NSURLRequest : NSObject
@property(readonly) NSURL *URL;
@end
@interface WKNavigationAction : NSObject
@property(readonly) NSURLRequest *request;
@end
@interface NSURL (Opennote)
@property(readonly) NSString *absoluteString;
@property(readonly) BOOL isFileURL;
@end
@interface UIApplication : NSObject
+ (instancetype)sharedApplication;
- (void)openURL:(NSURL *)url options:(NSDictionary *)options completionHandler:(void (^)(BOOL))completion;
@end
@interface NSDictionary : NSObject
+ (instancetype)dictionary;
@end

@class WKNavigation;
@interface NSSet : NSObject
- (id)anyObject;
@end
@interface UISceneConnectionOptions : NSObject
@property(readonly) NSSet *URLContexts;
@end
@interface UIOpenURLContext : NSObject
@property(readonly) NSURL *URL;
@end
@interface NSString (Spotify)
- (NSData *)dataUsingEncoding:(unsigned long)encoding;
@end
@interface NSData (Spotify)
- (NSString *)base64EncodedStringWithOptions:(unsigned long)options;
@end
@interface WKWebView (Spotify)
- (void)evaluateJavaScript:(NSString *)script completionHandler:(void (^)(id, NSError *))handler;
@end
