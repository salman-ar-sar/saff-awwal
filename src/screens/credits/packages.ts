// Names, licences and notices are kept as their authors wrote them, in every language. A test compares them with the
// installed packages.
export const MAGNETIC_MODEL = 'World Magnetic Model 2025, NOAA National Centers for Environmental Information and the British Geological Survey. Public domain.';

/** CC BY 4.0 asks for the name, the licence, a link and a note that it was changed. Sources: tools/opening. */
export const LETTERING = {
  title: 'أتموا الصف الأول فالأول',
  credit: 'Made from Thuluth artwork by Ba Alawi Masters Heritage Trust (https://baalwi.net), licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Letters were cut, joined, resized and arranged into this sentence.',
};

export interface Software { name: string; licence: 'MIT' | 'BSD-3-Clause' | 'Public domain'; copyright: string | null }

export const SOFTWARE: readonly Software[] = [
  { name: '@shopify/react-native-skia', licence: 'MIT', copyright: 'Copyright 2026-present, William Candillon Copyright 2021-2026, Shopify Inc.' },
  { name: 'adhan', licence: 'MIT', copyright: 'Copyright (c) 2016 Batoul Apps' },
  { name: 'expo', licence: 'MIT', copyright: 'Copyright (c) 2015-present 650 Industries, Inc. (aka Expo)' },
  { name: 'react', licence: 'MIT', copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.' },
  { name: 'react-native', licence: 'MIT', copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.' },
  { name: 'react-native-gesture-handler', licence: 'MIT', copyright: 'Copyright (c) 2016 Software Mansion <swmansion.com>' },
  { name: 'react-native-reanimated', licence: 'MIT', copyright: 'Copyright (c) 2016 Software Mansion <swmansion.com>' },
  { name: 'react-native-safe-area-context', licence: 'MIT', copyright: 'Copyright (c) 2019 Th3rd Wave' },
  { name: 'react-native-screens', licence: 'MIT', copyright: 'Copyright (c) 2018 Software Mansion <swmansion.com>' },
  { name: 'react-native-worklets', licence: 'MIT', copyright: 'Copyright (c) 2024 nobody' },
  { name: 'Skia', licence: 'BSD-3-Clause', copyright: 'Copyright (c) 2011 Google Inc. All rights reserved.' },
  { name: 'SQLite', licence: 'Public domain', copyright: null },
];

/** Part of the Android app only. Not open source: its terms are Google's own. */
export const ML_KIT = { name: 'ML Kit Text Recognition', owner: 'Google', terms: 'ML Kit Terms of Service, https://developers.google.com/ml-kit/terms' };

/** The licence asks for its text to travel with the software. */
export const MIT_TEXT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** Skia's own, which has to travel with it too. */
export const BSD_TEXT = `Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

* Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`;
