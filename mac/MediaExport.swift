import AppKit
import UniformTypeIdentifiers

// WebKit sends bounded chunks. The page never chooses a destination path.
// Keep one transfer, validate the format and finish with an atomic write.
final class MediaExport {
  private var data = Data()
  private var expected = 0
  private var name = ""
  private var ext = ""
  private var saving = false
  private let extensions = ["image/png": "png", "video/mp4": "mp4", "video/webm": "webm"]

  func reset() {
    data = Data()
    expected = 0
  }
  private func matchesFormat() -> Bool {
    switch ext {
    case "png": return data.starts(with: [137, 80, 78, 71, 13, 10, 26, 10])
    case "webm": return data.starts(with: [0x1A, 0x45, 0xDF, 0xA3])
    case "mp4": return data.dropFirst(4).starts(with: "ftyp".utf8)
    default: return false
    }
  }
  func receive(_ body: Any, window: NSWindow, test: Bool, reply: @escaping (Any?, String?) -> Void) {
    guard !saving, let request = body as? [String: Any], let op = request["op"] as? String else {
      reply(nil, "Export unavailable")
      return
    }
    func reject() {
      reset()
      reply(nil, "Invalid capture")
    }
    switch op {
    case "begin":
      guard expected == 0 else { reply(nil, "Export in progress"); return }
      guard let size = request["size"] as? Int, (1...64 * 1024 * 1024).contains(size),
        let mime = request["type"] as? String, let suffix = extensions[mime],
        let title = request["name"] as? String, title.utf8.count <= 256,
        !title.contains("/"), !title.contains(":"), title.hasSuffix("." + suffix)
      else { reject(); return }
      expected = size
      ext = suffix
      name = title.hasPrefix(".") ? "Prism." + suffix : title
      data.reserveCapacity(size)
      reply(true, nil)
    case "chunk":
      guard let bytes = request["bytes"] as? String, bytes.utf8.count <= 512 * 1024,
        let chunk = Data(base64Encoded: bytes), !chunk.isEmpty,
        data.count + chunk.count <= expected
      else { reject(); return }
      data.append(chunk)
      reply(true, nil)
    case "save":
      guard expected > 0, data.count == expected, matchesFormat() else { reject(); return }
      let output = data
      reset()
      if test {
        print("WebKit export", ext, output.count, "bytes")
        reply(true, nil)
        return
      }
      saving = true
      let panel = NSSavePanel()
      panel.allowedContentTypes = [UTType(filenameExtension: ext) ?? .movie]
      panel.nameFieldStringValue = name
      panel.beginSheetModal(for: window) { response in
        self.saving = false
        guard response == .OK, let url = panel.url else { reply(false, nil); return }
        do {
          try output.write(to: url, options: .atomic)
          reply(true, nil)
        } catch { reply(nil, "Save failed") }
      }
    case "cancel":
      reset()
      reply(true, nil)
    default: reject()
    }
  }
}
