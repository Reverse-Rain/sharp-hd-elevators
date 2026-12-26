// Enhances rendered frames with the Mac's own video tools, no re-rendering:
// small frames are enlarged and sharpened, and one new frame is made between every two.
//   swiftc -O tools/enhance.swift -o .render/enhance && .render/enhance <in dir> <out dir> <shot> <first> <last>
// Frame i of the input becomes frame 2i of the output; the odd ones are new.
import VideoToolbox
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let W = 1600, H = 900, arg = CommandLine.arguments, srgb = CGColorSpace(name: CGColorSpace.sRGB)!
guard arg.count > 5, let first = Int(arg[4]), let last = Int(arg[5]) else { print("enhance <in> <out> <shot> <first> <last>"); exit(2) }
let ci = CIContext(options: [.workingColorSpace: NSNull(), .cacheIntermediates: false])

func buffer(_ w: Int, _ h: Int, _ attributes: [String: Any]) -> CVPixelBuffer {
  var a = attributes; a[kCVPixelBufferWidthKey as String] = w; a[kCVPixelBufferHeightKey as String] = h
  var f = a[kCVPixelBufferPixelFormatTypeKey as String]; if let list = f as? [Any] { f = list.first }
  var b: CVPixelBuffer?; CVPixelBufferCreate(nil, w, h, (f as! NSNumber).uint32Value, a as CFDictionary, &b)
  for (k, v) in [(kCVImageBufferColorPrimariesKey, kCVImageBufferColorPrimaries_ITU_R_709_2), (kCVImageBufferTransferFunctionKey, kCVImageBufferTransferFunction_ITU_R_709_2), (kCVImageBufferYCbCrMatrixKey, kCVImageBufferYCbCrMatrix_ITU_R_709_2)] { CVBufferSetAttachment(b!, k, v, .shouldPropagate) }
  return b!
}
func load(_ p: String) -> CIImage { guard let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: p) as CFURL, nil), let g = CGImageSourceCreateImageAtIndex(s, 0, nil) else { print("cannot read", p); exit(1) }; return CIImage(cgImage: g, options: [.colorSpace: NSNull()]) }
func save(_ i: CIImage, _ p: String) {
  let g = ci.createCGImage(i, from: CGRect(x: 0, y: 0, width: W, height: H), format: .RGBA8, colorSpace: srgb)!
  let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: p + ".part") as CFURL, UTType.png.identifier as CFString, 1, nil)!; CGImageDestinationAddImage(d, g, nil); CGImageDestinationFinalize(d); rename(p + ".part", p)
}
func put(_ i: CIImage, _ b: CVPixelBuffer) { ci.render(i, to: b, bounds: i.extent, colorSpace: nil) }
func scaled(_ i: CIImage, _ k: CGFloat) -> CIImage { let f = CIFilter(name: "CILanczosScaleTransform")!; f.setValue(i.clampedToExtent(), forKey: kCIInputImageKey); f.setValue(k, forKey: kCIInputScaleKey); return f.outputImage!.cropped(to: CGRect(x: 0, y: 0, width: W, height: H)) }
func image(_ b: CVPixelBuffer) -> CIImage { CIImage(cvPixelBuffer: b, options: [.colorSpace: NSNull()]) }
func frame(_ b: CVPixelBuffer, _ t: Int) -> VTFrameProcessorFrame { VTFrameProcessorFrame(buffer: b, presentationTimeStamp: CMTime(value: CMTimeValue(t), timescale: 24))! }

let shot = arg[3], name = { (d: String, n: Int) in "\(d)/\(shot)_" + String(format: "%03d", n) + ".png" }
var scaler: (VTFrameProcessor, VTLowLatencySuperResolutionScalerConfiguration)?
func enlarge(_ i: CIImage, _ t: Int) throws -> CIImage {
  let w = Int(i.extent.width), h = Int(i.extent.height); if w >= W { return i }
  if scaler == nil { let c = VTLowLatencySuperResolutionScalerConfiguration(frameWidth: w, frameHeight: h, scaleFactor: 1.5), p = VTFrameProcessor(); try p.startSession(configuration: c); scaler = (p, c) }
  let (p, c) = scaler!, a = buffer(w, h, c.sourcePixelBufferAttributes), b = buffer(w * 3 / 2, h * 3 / 2, c.destinationPixelBufferAttributes); put(i, a)
  let done = DispatchSemaphore(value: 0); var bad: Error?
  p.process(parameters: VTLowLatencySuperResolutionScalerParameters(sourceFrame: frame(a, t), destinationFrame: frame(b, t))) { _, e in bad = e; done.signal() }; done.wait(); if let bad { throw bad }
  // a third of the plain enlargement takes the hard edge off the sharpening
  let mix = CIFilter(name: "CIDissolveTransition")!; mix.setValue(scaled(i, CGFloat(W) / CGFloat(w)), forKey: kCIInputImageKey); mix.setValue(scaled(image(b), CGFloat(W) / CGFloat(w * 3 / 2)), forKey: kCIInputTargetImageKey); mix.setValue(0.68, forKey: kCIInputTimeKey)
  return mix.outputImage!.cropped(to: CGRect(x: 0, y: 0, width: W, height: H))
}
guard let fc = VTFrameRateConversionConfiguration(frameWidth: W, frameHeight: H, usePrecomputedFlow: false, qualityPrioritization: .quality, revision: .revision1) else { print("no frame conversion"); exit(1) }
let fp = VTFrameProcessor(); try fp.startSession(configuration: fc)
var before: CVPixelBuffer?
for n in first...last {
  try autoreleasepool {
    let t0 = Date(), big = try enlarge(load(name(arg[1], n)), n), now = buffer(W, H, fc.sourcePixelBufferAttributes); put(big, now); save(big, name(arg[2], 2 * n))
    if let before {
      let mid = buffer(W, H, fc.destinationPixelBufferAttributes), done = DispatchSemaphore(value: 0); var bad: Error?
      let q = VTFrameRateConversionParameters(sourceFrame: frame(before, 2 * n - 2), nextFrame: frame(now, 2 * n), opticalFlow: nil, interpolationPhase: [0.5], submissionMode: .random, destinationFrames: [frame(mid, 2 * n - 1)])!
      fp.process(parameters: q) { _, e in bad = e; done.signal() }; done.wait(); if let bad { throw bad }
      save(image(mid), name(arg[2], 2 * n - 1))
    }
    before = now; print("\(shot) \(n) \(String(format: "%.2f", Date().timeIntervalSince(t0))) s"); fflush(stdout)
  }
}
