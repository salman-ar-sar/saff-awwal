Pod::Spec.new do |s|
  s.name           = 'SaffWidgetPort'
  s.version        = '1.0.0'
  s.summary        = 'Hands the prayer times to the home screen widget.'
  s.license        = 'UNLICENSED'
  s.author         = 'Saff Awwal'
  s.homepage       = 'https://example.invalid'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = 'ios/**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
