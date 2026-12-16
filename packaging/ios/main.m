#if __has_include(<UIKit/UIKit.h>)
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#else
#import "interfaces.h"
#endif

// Expose only catalog queries and public song pages to the bundled player.
@interface AppleCatalog : NSObject <WKScriptMessageHandlerWithReply>
@end
@implementation AppleCatalog
- (void)userContentController:(WKUserContentController *)controller
      didReceiveScriptMessage:(WKScriptMessage *)message
                 replyHandler:(void (^)(id, NSString *))reply {
    NSString *path = message.body;
    if (![path isKindOfClass:[NSString class]] || path.length > 2500) {
        reply(0, @"invalid search");
        return;
    }
    NSURL *url = 0;
    BOOL portrait = [path hasPrefix:@"portrait/"];
    BOOL songPage = [path hasPrefix:@"genius/"];
    if (songPage && [path hasSuffix:@"-lyrics"] && path.length <= 226) {
        NSString *slug = [path substringFromIndex:7];
        for (unsigned long i=0; i<slug.length; i++) {
            unsigned short c=[slug characterAtIndex:i];
            if (c!='-' && !(c>='a' && c<='z') && !(c>='A' && c<='Z') && !(c>='0' && c<='9')) {
                reply(0, @"invalid song");
                return;
            }
        }
        url = [NSURL URLWithString:[@"https://genius.com/" stringByAppendingString:slug]];
    } else if (portrait && path.length>9 && path.length<=21) {
        NSString *album = [path substringFromIndex:9];
        for (unsigned long i=0; i<album.length; i++) {
            unsigned short c=[album characterAtIndex:i];
            if (c<(i?'0':'1') || c>'9') { reply(0, @"invalid album"); return; }
        }
        url = [NSURL URLWithString:[@"https://music.apple.com/us/album/" stringByAppendingString:album]];
    } else if ([path hasPrefix:@"search?"] || [path hasPrefix:@"lookup?"]) {
        url = [NSURL URLWithString:[@"https://itunes.apple.com/" stringByAppendingString:path]];
    }
    if (!url) { reply(0, @"invalid search"); return; }
    [[[NSURLSession sharedSession] dataTaskWithURL:url completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        NSString *json = 0;
        if (!error && data.length && data.length <= 3000000 &&
            (!portrait || [response.URL.absoluteString hasPrefix:@"https://music.apple.com/"]) &&
            (!songPage || [response.URL.absoluteString hasPrefix:@"https://genius.com/"])) {
            json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        }
        [[NSOperationQueue mainQueue] addOperationWithBlock:^{
            if (json) reply(json, 0);
            else reply(0, @"music service unavailable");
        }];
    }] resume];
}
@end

@interface OpennoteDelegate : NSObject <UIApplicationDelegate>
@end

@implementation OpennoteDelegate
@end

@interface OpennoteSceneDelegate : NSObject <UIWindowSceneDelegate, WKNavigationDelegate>
@property(nonatomic,strong) UIWindow *window;
@property(nonatomic,strong) WKWebView *browser;
@property(nonatomic) BOOL retried;
@end

@implementation OpennoteSceneDelegate

- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session
      options:(UISceneConnectionOptions *)options {
    self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    UIViewController *controller = [[UIViewController alloc] init];
    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    [config.userContentController addScriptMessageHandlerWithReply:[[AppleCatalog alloc] init]
        contentWorld:[WKContentWorld pageWorld] name:@"apple"];
    config.mediaTypesRequiringUserActionForPlayback = 0;
    self.browser = [[WKWebView alloc] initWithFrame:self.window.bounds configuration:config];
    self.browser.navigationDelegate = self;
    controller.view = self.browser;
    self.window.rootViewController = controller;
    [self.window makeKeyAndVisible];
    [self loadPage];
}

- (void)loadPage {
    NSURL *url = [[NSBundle mainBundle] URLForResource:@"index" withExtension:@"html"];
    if (url) {
        [self.browser loadFileURL:url allowingReadAccessToURL:[url URLByDeletingLastPathComponent]];
    } else {
        [self showError];
    }
}

- (void)showError {
    [self.browser loadHTMLString:@"<body style='background:#09090a;color:white;font:48px system-ui'>couldn’t load opennote. please reopen the app.</body>" baseURL:0];
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decision {
    NSURL *url = action.request.URL;
    if (url.isFileURL || [url.absoluteString hasPrefix:@"about:blank"]) {
        decision(WKNavigationActionPolicyAllow);
        return;
    }
    decision(WKNavigationActionPolicyCancel);
    if ([url.absoluteString hasPrefix:@"https://__ACCOUNT_HOST__/music/"] ||
        [url.absoluteString hasPrefix:@"https://music.apple.com/"] ||
        [url.absoluteString hasPrefix:@"https://genius.com/"] ||
        [url.absoluteString hasPrefix:@"https://lrclib.net/"]) {
        [[UIApplication sharedApplication] openURL:url options:[NSDictionary dictionary] completionHandler:0];
    }
}

- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
    if (self.retried) {
        [self showError];
        return;
    }
    self.retried = 1;
    [self loadPage];
}
@end

int main(int argc, char **argv) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, 0, @"OpennoteDelegate");
    }
}
