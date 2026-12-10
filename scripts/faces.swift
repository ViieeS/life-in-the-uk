// Finds faces with macOS Vision. Usage: swift scripts/faces.swift <image>...
// Prints one JSON line per image: {"file","w","h","faces":[{"x","y","w","h","c"}]}, boxes normalised with a top-left origin.
import Foundation
import ImageIO
import Vision

for path in CommandLine.arguments.dropFirst() {
  let url = URL(fileURLWithPath: path)
  guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
    let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
  else {
    FileHandle.standardError.write("unreadable: \(path)\n".data(using: .utf8)!)
    continue
  }
  let request = VNDetectFaceRectanglesRequest()
  try VNImageRequestHandler(cgImage: image).perform([request])
  let faces = (request.results ?? []).map { f -> [String: Double] in
    let b = f.boundingBox
    return ["x": b.minX, "y": 1 - b.maxY, "w": b.width, "h": b.height, "c": Double(f.confidence)]
  }
  let line: [String: Any] = ["file": url.lastPathComponent, "w": image.width, "h": image.height, "faces": faces]
  print(String(data: try JSONSerialization.data(withJSONObject: line), encoding: .utf8)!)
}
