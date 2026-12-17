#if __has_include(<UIKit/UIKit.h>)
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#else
#import "interfaces.h"
#endif

// Expose only catalog queries and public song pages to the bundled player.
@interface MusicCatalog : NSObject <WKScriptMessageHandlerWithReply>
@end
@implementation MusicCatalog
- (void)userContentController:(WKUserContentController *)controller
      didReceiveScriptMessage:(WKScriptMessage *)message
                 replyHandler:(void (^)(id, NSString *))reply {
    NSString *path = message.body;
    if (![path isKindOfClass:[NSString class]] || path.length > 2500) {
        reply(0, @"invalid search");
        return;
    }
    NSURL *url = 0;
    BOOL spotify = [path hasPrefix:@"spotify/"];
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
    } else if (spotify) {
        unsigned long offset = 8;
        if ([path hasPrefix:@"spotify/album/"]) offset=14;
        else if ([path hasPrefix:@"spotify/artist/"]) offset=15;
        else if ([path hasPrefix:@"spotify/playlist/"]) offset=17;
        if (path.length!=offset+22) { reply(0, @"invalid spotify link"); return; }
        NSString *track = [path substringFromIndex:offset];
        for (unsigned long i=0; i<track.length; i++) {
            unsigned short c=[track characterAtIndex:i];
            if (!(c>='a' && c<='z') && !(c>='A' && c<='Z') && !(c>='0' && c<='9')) {
                reply(0, @"invalid track"); return;
            }
        }
        NSString *base = offset==8 ? @"https://open.spotify.com/track/" : @"https://open.spotify.com/embed/";
        url = [NSURL URLWithString:[base stringByAppendingString:[path substringFromIndex:8]]];
    }
    if (!url) { reply(0, @"invalid search"); return; }
    [[[NSURLSession sharedSession] dataTaskWithURL:url completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        NSString *json = 0;
        if (!error && data.length && data.length <= 3000000 &&
            (!spotify || [response.URL.absoluteString hasPrefix:@"https://open.spotify.com/"]) &&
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
@property(nonatomic) BOOL ready;
@property(nonatomic,strong) NSString *callback;
@end

@implementation OpennoteSceneDelegate

- (void)deliverCallback {
    if (!self.ready || !self.callback) return;
    NSString *script = [[@"window.opennoteReturn('" stringByAppendingString:self.callback] stringByAppendingString:@"')"];
    self.callback = 0;
    [self.browser evaluateJavaScript:script completionHandler:0];
}

- (void)scene:(UIScene *)scene openURLContexts:(NSSet *)contexts {
    UIOpenURLContext *context = [contexts anyObject];
    NSString *url = context.URL.absoluteString;
    if (url.length < 8192 && [url hasPrefix:@"app.opennote.notes://spotify/callback?"]) {
        self.callback = [[url dataUsingEncoding:NSUTF8StringEncoding] base64EncodedStringWithOptions:0];
        [self deliverCallback];
    }
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    self.ready = 1;
    [self deliverCallback];
}

- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session
      options:(UISceneConnectionOptions *)options {
    self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    UIViewController *controller = [[UIViewController alloc] init];
    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    [config.userContentController addScriptMessageHandlerWithReply:[[MusicCatalog alloc] init]
        contentWorld:[WKContentWorld pageWorld] name:@"music"];
    config.mediaTypesRequiringUserActionForPlayback = 0;
    self.browser = [[WKWebView alloc] initWithFrame:self.window.bounds configuration:config];
    self.browser.navigationDelegate = self;
    controller.view = self.browser;
    self.window.rootViewController = controller;
    [self.window makeKeyAndVisible];
    [self scene:scene openURLContexts:options.URLContexts];
    [self loadPage];
}

- (void)loadPage {
    self.ready = 0;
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
    if ([url.absoluteString hasPrefix:@"https://accounts.spotify.com/authorize?"] ||
        [url.absoluteString hasPrefix:@"https://open.spotify.com/"] ||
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
