// Runs the iPhone reader on a Mac: readtext <image> [boxes.json [arabic]]  (boxes: [{x,y,w,h}] in 0..1). Prints JSON.
import CoreGraphics
import Foundation
import ImageIO

let args = CommandLine.arguments
guard args.count > 1, let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: args[1]) as CFURL, nil),
  let image = TextReading.upright(source, side: TextReading.readSide)
else { exit(1) }
let tokens: [Any]
var arabic = args.count > 3
if args.count > 2 {
  let boxes = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: args[2]))) as! [[String: Double]]
  tokens = try boxes.map { b -> Any in
    try TextReading.cell(image, box: CGRect(x: b["x"]!, y: b["y"]!, width: b["w"]!, height: b["h"]!), arabic: arabic) ?? NSNull()
  }
} else {
  let page = try TextReading.page(image)
  tokens = page.tokens.map(\.record)
  arabic = page.arabic
}
let out: [String: Any] = ["tokens": tokens, "width": image.width, "height": image.height, "arabic": arabic]
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: out))
