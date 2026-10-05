// Renders every clip in media/catalog.json twice: a progressive MP4 for VAST, and
// fragmented MP4 segments for HLS. All pictures are drawn here, so the repo ships
// no third-party footage. macOS only:  swift tools/media/make-media.swift
import AVFoundation
import AppKit
import UniformTypeIdentifiers

struct Clip: Decodable { let id: String; let title: String; let durationS: Int; let color: String }
struct Catalog: Decodable { let width: Int; let height: Int; let segmentS: Int; let content: Clip; let slate: Clip; let ads: [Clip] }

let mediaDir = URL(fileURLWithPath: "media")
let catalog = try JSONDecoder().decode(Catalog.self, from: Data(contentsOf: mediaDir.appendingPathComponent("catalog.json")))
let fps = 25

final class SegmentSaver: NSObject, AVAssetWriterDelegate {
    let dir: URL
    var count = 0
    init(dir: URL) { self.dir = dir }
    func assetWriter(_ writer: AVAssetWriter, didOutputSegmentData data: Data, segmentType: AVAssetSegmentType) {
        let name = segmentType == .initialization ? "init.mp4" : "seg\(count).m4s"
        if segmentType != .initialization { count += 1 }
        try! data.write(to: dir.appendingPathComponent(name))
    }
}

func color(_ hex: String) -> NSColor {
    let v = Int(hex.dropFirst(), radix: 16)!
    return NSColor(srgbRed: CGFloat(v >> 16) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
}

func draw(_ clip: Clip, frame: Int, label: String, into buffer: CVPixelBuffer) {
    CVPixelBufferLockBaseAddress(buffer, [])
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    let w = CVPixelBufferGetWidth(buffer), h = CVPixelBufferGetHeight(buffer)
    let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: w, height: h, bitsPerComponent: 8,
                        bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpace(name: CGColorSpace.sRGB)!,
                        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
    NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
    color(clip.color).setFill()
    CGRect(x: 0, y: 0, width: w, height: h).fill()
    func text(_ s: String, _ size: CGFloat, _ y: CGFloat, _ alpha: CGFloat) {
        let str = NSAttributedString(string: s, attributes: [
            .font: NSFont.monospacedDigitSystemFont(ofSize: size, weight: .semibold),
            .foregroundColor: NSColor.white.withAlphaComponent(alpha)])
        str.draw(at: CGPoint(x: (CGFloat(w) - str.size().width) / 2, y: y))
    }
    text(label, 16, 250, 0.7)
    text(clip.title, 34, 190, 1)
    text("\(frame / fps + 1) / \(clip.durationS) s", 26, 130, 0.9)
    NSColor.white.withAlphaComponent(0.9).setFill()
    CGRect(x: 0, y: 0, width: w * (frame + 1) / (clip.durationS * fps), height: 8).fill()
}

func render(_ clip: Clip, label: String, segmented: Bool) throws {
    let writer: AVAssetWriter
    var saver: SegmentSaver?
    if segmented {
        let dir = mediaDir.appendingPathComponent("hls/\(clip.id)")
        try? FileManager.default.removeItem(at: dir)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        writer = AVAssetWriter(contentType: UTType(AVFileType.mp4.rawValue)!)
        writer.outputFileTypeProfile = .mpeg4AppleHLS
        writer.preferredOutputSegmentInterval = CMTime(value: CMTimeValue(catalog.segmentS), timescale: 1)
        writer.initialSegmentStartTime = .zero
        saver = SegmentSaver(dir: dir)
        writer.delegate = saver
    } else {
        let url = mediaDir.appendingPathComponent("mp4/\(clip.id).mp4")
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? FileManager.default.removeItem(at: url)
        writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
        writer.shouldOptimizeForNetworkUse = true
    }
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: catalog.width, AVVideoHeightKey: catalog.height,
        AVVideoCompressionPropertiesKey: [
            AVVideoAverageBitRateKey: 150_000, AVVideoMaxKeyFrameIntervalKey: fps * catalog.segmentS,
            AVVideoAllowFrameReorderingKey: false, AVVideoProfileLevelKey: AVVideoProfileLevelH264Main31]])
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: catalog.width, kCVPixelBufferHeightKey as String: catalog.height])
    writer.add(input)
    guard writer.startWriting() else { throw writer.error! }
    writer.startSession(atSourceTime: .zero)
    for frame in 0..<(clip.durationS * fps) {
        while !input.isReadyForMoreMediaData { usleep(1000) }
        try autoreleasepool {
            var buffer: CVPixelBuffer?
            CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &buffer)
            draw(clip, frame: frame, label: label, into: buffer!)
            guard adaptor.append(buffer!, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: CMTimeScale(fps))) else { throw writer.error! }
        }
    }
    writer.endSession(atSourceTime: CMTime(value: CMTimeValue(clip.durationS), timescale: 1))
    input.markAsFinished()
    let done = DispatchSemaphore(value: 0)
    writer.finishWriting { done.signal() }
    done.wait()
    guard writer.status == .completed else { throw writer.error! }
    if let saver, saver.count != clip.durationS / catalog.segmentS {
        fatalError("\(clip.id): expected \(clip.durationS / catalog.segmentS) segments, got \(saver.count)")
    }
}

for (clip, label) in [(catalog.content, "PROGRAM"), (catalog.slate, "SLATE")] + catalog.ads.map({ ($0, "ADVERTISEMENT") }) {
    try render(clip, label: label, segmented: false)
    try render(clip, label: label, segmented: true)
    print("rendered \(clip.id)")
}
