"""Build an unsigned iPhone archive with Xcode or LLVM 19."""
from pathlib import Path
from check_layout import check_layout
import platform
import plistlib
import subprocess
import shutil
import zipfile

def run(*args):
    subprocess.run(args, check=True)

run('python3', 'packaging/bundle.py')
Path('dist').mkdir(exist_ok=True)
root = Path('build/ios')
shutil.rmtree(root/'Payload',ignore_errors=True)
app = root/'Payload/Opennote.app'
app.mkdir(parents=True, exist_ok=True)
binary = app/'Opennote'
source = 'build/native/main.m'
if platform.system() == 'Darwin':
    run('xcrun', '--sdk','iphoneos','clang','-arch','arm64','-miphoneos-version-min=16.0',
        '-Os','-fblocks','-fobjc-arc',source,'-framework','Foundation','-framework','UIKit',
        '-framework','WebKit','-o',binary)
else:
    # Darwin link interfaces only. The device provides the system libraries.
    libraries = {
        '/usr/lib/libSystem.B.dylib':['dyld_stub_binder','__NSConcreteStackBlock','__NSConcreteGlobalBlock','__Block_object_assign','__Block_object_dispose'],
        '/usr/lib/libobjc.A.dylib':['__objc_empty_cache','_objc_alloc','_objc_alloc_init',
            '_objc_autoreleasePoolPop','_objc_autoreleasePoolPush','_objc_msgSend',
            '_objc_retainBlock','_objc_release','_objc_retain','_objc_retainAutoreleasedReturnValue','_objc_storeStrong',
            '_objc_unsafeClaimAutoreleasedReturnValue','_OBJC_CLASS_$_NSObject',
            '_OBJC_METACLASS_$_NSObject'],
        'Foundation':['_OBJC_CLASS_$_NSDictionary','_OBJC_CLASS_$_NSBundle','_OBJC_CLASS_$_NSString','_OBJC_CLASS_$_NSURL','_OBJC_CLASS_$_NSURLSession','_OBJC_CLASS_$_NSOperationQueue'],
        'CoreFoundation':['___CFConstantStringClassReference'],
        'UIKit':['_UIApplicationMain','_OBJC_CLASS_$_UIApplication','_OBJC_CLASS_$_UIViewController',
                 '_OBJC_CLASS_$_UIWindow'],
        'WebKit':['_OBJC_CLASS_$_WKWebView','_OBJC_CLASS_$_WKWebViewConfiguration','_OBJC_CLASS_$_WKContentWorld']
    }
    stubs = []
    for name,symbols in libraries.items():
        path = name if name.startswith('/') else f'/System/Library/Frameworks/{name}.framework/{name}'
        stub = root/(Path(name).name+'.tbd')
        stub.write_text(f"""--- !tapi-tbd
tbd-version: 4
targets: [ arm64-ios ]
install-name: '{path}'
exports:
  - targets: [ arm64-ios ]
    symbols: [ {', '.join(symbols)} ]
...
""")
        stubs.append(stub)
    run('clang-19','-target','arm64-apple-ios16.0','-Os','-fblocks','-fobjc-arc','-c',source,'-o',root/'main.o')
    run('ld64.lld-19','-arch','arm64','-platform_version','ios','16.0','17.0',
        '-no_adhoc_codesign','-o',binary,root/'main.o',*stubs)
check_layout(binary.read_bytes())
binary.chmod(0o755)
for size,scale in [(120,2),(180,3)]:
    icon = app/f'Icon60@{scale}x.png'
    if platform.system() == 'Darwin':
        run('sips', '-z', str(size), str(size), 'public/opennote-512.png','--out',icon)
    else:
        run('convert','public/opennote-512.png','-resize',str(size),icon)
info = dict(CFBundleName='opennote', CFBundleDisplayName='opennote',
    CFBundleExecutable='Opennote',CFBundleIdentifier='app.opennote.notes',
    CFBundleShortVersionString='1.0.0',CFBundleVersion='20',CFBundlePackageType='APPL',
    CFBundleURLTypes=[dict(CFBundleURLName='spotify',CFBundleURLSchemes=['app.opennote.notes'])],
    CFBundleInfoDictionaryVersion='6.0',CFBundleDevelopmentRegion='en',LSRequiresIPhoneOS=True,
    NSPhotoLibraryUsageDescription='choose a picture for your profile or song artwork.',
    NSCameraUsageDescription='take a picture for your profile or song artwork.',
    UIDeviceFamily=[1],MinimumOSVersion='16.0',UILaunchScreen={},UIUserInterfaceStyle='Dark',
    UIApplicationSceneManifest={
        'UIApplicationSupportsMultipleScenes': False,
        'UISceneConfigurations': {
            'UIWindowSceneSessionRoleApplication': [{
                'UISceneConfigurationName':'main',
                'UISceneClassName':'UIWindowScene',
                'UISceneDelegateClassName':'OpennoteSceneDelegate'
            }]
        }
    },
    CFBundleSupportedPlatforms=['iPhoneOS'], UIRequiredDeviceCapabilities=['arm64'],
    CFBundleIcons={'CFBundlePrimaryIcon':{'CFBundleIconFiles':['Icon60']}})
(app/'Info.plist').write_bytes(plistlib.dumps(info))
shutil.copytree('build/web',app,dirs_exist_ok=True)

# The installer and WebKit may run as different users. Do not inherit the
# build machine's restrictive umask on resources or bundle directories.
for entry in [app, *app.rglob('*')]:
    entry.chmod(0o755 if entry.is_dir() or entry == binary else 0o644)
with zipfile.ZipFile('dist/opennote.ipa','w',zipfile.ZIP_DEFLATED) as archive:
    for file in app.rglob('*'):
        if file.is_file():
            archive.write(file,file.relative_to(root))
