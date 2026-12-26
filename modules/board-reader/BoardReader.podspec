Pod::Spec.new do |s|
  s.name           = 'BoardReader'
  s.version        = '1.0.0'
  s.summary        = 'Reads a masjid LED board from a photo, on the phone.'
  s.license        = 'UNLICENSED'
  s.author         = 'Saff Awwal'
  s.homepage       = 'https://example.invalid'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  # The reader in cpp/ is shared with Android. Its header is C++, so Swift must never see it.
  s.source_files = 'ios/**/*.{h,mm,swift}', 'cpp/*.{h,cpp}'
  s.private_header_files = 'cpp/*.h'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
    'GCC_OPTIMIZATION_LEVEL' => '2'
  }
end
