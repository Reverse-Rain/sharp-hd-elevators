// Enlarges finished frames to 2560x1440 with the Mac's best picture enhancer. For the pictures shown when the page stands still.
//   sharpen <frames dir> <out dir>       about 5 s a frame, carries on where it stopped. The enhancer hands back linear light, so it is turned back to sRGB.
import VideoToolbox
import CoreImage
import ImageIO
import UniformTypeIdentifiers
let arg = CommandLine.arguments, ci = CIContext(options: [.workingColorSpace: NSNull(), .cacheIntermediates: false])
let files = try FileManager.default.contentsOfDirectory(atPath: arg[1]).filter { $0.hasSuffix(".png") }.sorted()
func read(_ p: String) -> CIImage { let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: p) as CFURL, nil)!; return CIImage(cgImage: CGImageSourceCreateImageAtIndex(s, 0, nil)!, options: [.colorSpace: NSNull()]) }
var at = (0, 0), c: VTSuperResolutionScalerConfiguration!, p: VTFrameProcessor!
func start(_ w: Int, _ h: Int) throws {
  at = (w, h); p?.endSession(); c = VTSuperResolutionScalerConfiguration(frameWidth: w, frameHeight: h, scaleFactor: 4, inputType: .image, usePrecomputedFlow: false, qualityPrioritization: .normal, revision: .revision1)!
  if c.configurationModelStatus != .ready { let s = DispatchSemaphore(value: 0); c.downloadConfigurationModel { _ in s.signal() }; s.wait() }
  p = VTFrameProcessor(); try p.startSession(configuration: c)
}
func buffer(_ w: Int, _ h: Int, _ at: [String: Any]) -> CVPixelBuffer { var a = at; a[kCVPixelBufferWidthKey as String] = w; a[kCVPixelBufferHeightKey as String] = h; var f = a[kCVPixelBufferPixelFormatTypeKey as String]; if let l = f as? [Any] { f = l.first }; var b: CVPixelBuffer?; CVPixelBufferCreate(nil, w, h, (f as! NSNumber).uint32Value, a as CFDictionary, &b)
  for (k, v) in [(kCVImageBufferColorPrimariesKey, kCVImageBufferColorPrimaries_ITU_R_709_2), (kCVImageBufferTransferFunctionKey, kCVImageBufferTransferFunction_ITU_R_709_2), (kCVImageBufferYCbCrMatrixKey, kCVImageBufferYCbCrMatrix_ITU_R_709_2)] { CVBufferSetAttachment(b!, k, v, .shouldPropagate) }; return b! }
for (n, name) in files.enumerated() where !FileManager.default.fileExists(atPath: arg[2] + "/" + name) { try autoreleasepool {
  let im = read(arg[1] + "/" + name), w = Int(im.extent.width), h = Int(im.extent.height); if at != (w, h) { try start(w, h) }
  let a = buffer(w, h, c.sourcePixelBufferAttributes), b = buffer(w * 4, h * 4, c.destinationPixelBufferAttributes); ci.render(im, to: a, bounds: im.extent, colorSpace: nil)
  let s = DispatchSemaphore(value: 0), z = CMTime(value: 0, timescale: 24); var bad: Error?
  p.process(parameters: VTSuperResolutionScalerParameters(sourceFrame: VTFrameProcessorFrame(buffer: a, presentationTimeStamp: z)!, previousFrame: nil, previousOutputFrame: nil, opticalFlow: nil, submissionMode: .random, destinationFrame: VTFrameProcessorFrame(buffer: b, presentationTimeStamp: z)!)!) { _, e in bad = e; s.signal() }; s.wait(); if let bad { throw bad }
  let f = CIFilter(name: "CILanczosScaleTransform")!; f.setValue(CIImage(cvPixelBuffer: b, options: [.colorSpace: NSNull()]).applyingFilter("CILinearToSRGBToneCurve").clampedToExtent(), forKey: kCIInputImageKey); f.setValue(2560.0 / Double(w * 4), forKey: kCIInputScaleKey)
  let g = ci.createCGImage(f.outputImage!, from: CGRect(x: 0, y: 0, width: 2560, height: 1440), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)!, d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: arg[2] + "/" + name + ".part") as CFURL, UTType.png.identifier as CFString, 1, nil)!; CGImageDestinationAddImage(d, g, nil); CGImageDestinationFinalize(d)
  rename(arg[2] + "/" + name + ".part", arg[2] + "/" + name); print(n + 1, "of", files.count, name); fflush(stdout); usleep(300_000)
} }
print("all sharp")
