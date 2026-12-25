import AppKit
import UniformTypeIdentifiers
import WebKit

// The app source also contains a literal HTML tag for second-generation
// sharing. Only modify the opening tag at the beginning of the document.
func sharedPage(_ page: String, _ op: String) -> String? {
  guard op.utf8.count <= 10460,
    op.range(of: #"\A(?:t1~[A-Za-z0-9_-]{1,192}#)?[A-Za-z0-9_~.!-]+\z"#, options: .regularExpression) != nil,
    let start = page.range(of: #"<html lang="en">"#)
  else { return nil }
  return page.replacingCharacters(in: start, with: #"<html lang="en" data-invite="\#(op)">"#)
}

final class App: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate,
  WKScriptMessageHandlerWithReply, NSWindowDelegate
{
  let page = Bundle.main.url(forResource: "Prism", withExtension: "html")!
  let test = CommandLine.arguments.contains("--smoke")
  let capture = SystemTap()
  let media = MediaExport()
  private var sending = false
  private var recovery = Recovery()
  private var askingToReload = false
  private var window: NSWindow!
  private var web: WKWebView!
  func applicationDidFinishLaunching(_ notification: Notification) {
    let config = WKWebViewConfiguration()
    config.preferences.isElementFullscreenEnabled = true
    if test { config.websiteDataStore = .nonPersistent() }
    config.userContentController.addScriptMessageHandler(
      self, contentWorld: .page, name: "prismAudio")
    config.userContentController.addScriptMessageHandler(
      self, contentWorld: .page, name: "prismShare")
    config.userContentController.addScriptMessageHandler(
      self, contentWorld: .page, name: "prismExport")
    web = WKWebView(frame: .zero, configuration: config)
    web.navigationDelegate = self
    web.uiDelegate = self
    let size = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1440, height: 900)
    let rect = NSRect(
      x: 0, y: 0, width: min(1340, size.width * 0.92), height: min(920, size.height * 0.86))
    window = NSWindow(
      contentRect: rect, styleMask: [.titled, .resizable, .closable, .miniaturizable],
      backing: .buffered, defer: false)
    window.delegate = self
    window.acceptsMouseMovedEvents = true
    capture.changed = { [weak self] in self?.stopCapture() }
    window.contentView = web
    window.title = "Prism"
    window.minSize = NSSize(width: 720, height: 540)
    window.center()
    window.isReleasedWhenClosed = false
    if !test {
      let bar = NSMenu()
      let menu = NSMenu(title: "Prism")
      menu.addItem(
        withTitle: "Quit Prism", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
      bar.addItem(withTitle: "", action: nil, keyEquivalent: "").submenu = menu
      let edit = NSMenu(title: "Edit")
      for (name, key) in [("Cut", "x"), ("Copy", "c"), ("Paste", "v"), ("Select All", "a")] {
        edit.addItem(
          withTitle: name,
          action: NSSelectorFromString(
            name.prefix(1).lowercased() + name.dropFirst().replacingOccurrences(of: " ", with: "")
              + ":"), keyEquivalent: key)
      }
      bar.addItem(withTitle: "", action: nil, keyEquivalent: "").submenu = edit
      NSApp.mainMenu = bar
      window.makeKeyAndOrderFront(nil)
      NSApp.activate()
    } else {
      // WebKit suspends animation frames in an unordered or covered window.
      // Keep the window behind the desktop and tell WebKit it is visible, so
      // the test exercises the same canvas as a real capture without being seen.
      window.ignoresMouseEvents = true
      window.setContentSize(NSSize(width: 800, height: 600))
      window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) - 1)
      let occlusion = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
      if let method = web.method(for: occlusion), web.responds(to: occlusion) {
        typealias Setter = @convention(c) (AnyObject, Selector, Bool) -> Void
        unsafeBitCast(method, to: Setter.self)(web!, occlusion, false)
      }
      window.orderBack(nil)
      DispatchQueue.main.asyncAfter(deadline: .now() + 30) {
        print("WebKit timeout waiting for preview or capture")
        exit(1)
      }
    }
    NSWorkspace.shared.notificationCenter.addObserver(
      self, selector: #selector(stopCapture), name: NSWorkspace.willSleepNotification, object: nil)
    web.loadFileURL(page, allowingReadAccessTo: page)
  }
  func windowDidMiniaturize(_ notification: Notification) { stopCapture() }
  @objc private func stopCapture() {
    capture.stop()
    web.evaluateJavaScript("window.dispatchEvent(new Event('prismStopped'))")
  }
  func applicationDidHide(_ notification: Notification) { stopCapture() }
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
  func applicationWillTerminate(_ notification: Notification) { capture.stop() }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    capture.stop()
    media.reset()
    sending = false
    if test { print("WebKit terminated during smoke test"); exit(1) }
    guard !askingToReload else { return }
    if recovery.shouldReload() {
      webView.loadFileURL(page, allowingReadAccessTo: page)
      return
    }
    askingToReload = true
    let alert = NSAlert()
    alert.messageText = "Prism keeps stopping"
    alert.informativeText = "The player stopped three times in a minute. Reload to try again or quit Prism."
    alert.addButton(withTitle: "Reload")
    alert.addButton(withTitle: "Quit")
    alert.beginSheetModal(for: window) { [weak self] response in
      guard let self else { return }
      self.askingToReload = false
      if response == .alertFirstButtonReturn {
        self.recovery.reset()
        webView.loadFileURL(self.page, allowingReadAccessTo: self.page)
      } else {
        NSApp.terminate(nil)
      }
    }
  }
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    decisionHandler(action.request.url == page ? .allow : .cancel)
  }
  func webView(
    _ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
    initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void
  ) {
    let panel = NSOpenPanel()
    panel.allowedContentTypes = [.audio]
    panel.beginSheetModal(for: window) { response in
      completionHandler(response == .OK ? panel.urls : nil)
    }
  }
  func userContentController(
    _ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping (Any?, String?) -> Void
  ) {
    guard message.frameInfo.isMainFrame, web.url == page else {
      replyHandler(nil, "Unavailable")
      return
    }
    if message.name == "prismExport" {
      media.receive(message.body, window: window, test: test, reply: replyHandler)
      return
    }
    guard !test, let op = message.body as? String
    else {
      replyHandler(nil, "Unavailable")
      return
    }
    if message.name == "prismShare" {
      // Only an inert invitation can be embedded in the original, trusted bundle.
      guard let page = try? String(contentsOf: self.page, encoding: .utf8),
        let output = sharedPage(page, op)
      else {
        replyHandler(nil, "Invalid scene")
        return
      }
      let save = NSSavePanel()
      save.allowedContentTypes = [.html]
      save.nameFieldStringValue = "Prism scene.html"
      save.beginSheetModal(for: window) { result in
        guard result == .OK, let url = save.url else {
          replyHandler(false, nil)
          return
        }
        do {
          try output.write(to: url, atomically: true, encoding: .utf8)
          replyHandler(true, nil)
        } catch { replyHandler(nil, "Save failed") }
      }
      return
    }
    if op == "stop" {
      capture.stop()
      replyHandler(true, nil)
      return
    }
    guard op.hasPrefix("start:"), let id = Int(op.dropFirst(6)) else {
      replyHandler(nil, "Unknown request")
      return
    }
    do {
      try capture.start { [weak self] samples, rate, sampleTime in
        guard let self, !self.sending else { return }
        self.sending = true
        self.web.callAsyncJavaScript(
          "window.dispatchEvent(new CustomEvent('prismPCM',{detail:{samples,rate,id,sampleTime}}))",
          arguments: ["samples": samples, "rate": rate, "sampleTime": sampleTime, "id": id],
          in: nil, in: .page
        ) { [weak self] _ in self?.sending = false }
      }
      replyHandler(true, nil)
    } catch {
      capture.stop()
      replyHandler(nil, "Unable to start system audio. Check System Settings → Privacy & Security.")
    }
  }
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard test else { return }
    web.callAsyncJavaScript(
      """
      for(let i=0;i<100&&!document.body.dataset.ready&&document.querySelector('#error').hidden;i++) await new Promise(r=>setTimeout(r,80))
      if(!document.body.dataset.ready) throw Error(document.querySelector('#error').textContent || 'No renderer')
      if (document.querySelector('#title').textContent !== 'Hyperbloom') throw Error('Wrong opening scene')
      document.querySelector('#source').click()
      const ui = document.querySelector('#sheet').textContent
      if (!ui.includes('Mac audio')) throw Error('No system input option')
      if (!ui.includes('Sunroof') || ui.includes('First Light')) throw Error('Unexpected demo choices')
      document.querySelector('#close').click()
      document.querySelector('#make').click()
      const $ = s => document.querySelector(s)
      const wait = async (f, label) => {
        const until = performance.now()+7500
        while(performance.now()<until && !f()) await new Promise(r=>setTimeout(r,40))
        if (!f()) throw Error(label+' · '+document.visibilityState+' · '+($('#captureStatus')?.textContent || ''))
      }
      const tips = $('.inside .exampleButton')
      tips.click()
      const tiles = [...document.querySelectorAll('.examplePair canvas')]
      await wait(() => tiles.length === 2 && tiles.every(c =>
        c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((n,i) => i%4 !== 3 && n>40)
      ), 'Missing Make examples')
      $('#close').click()
      if (document.activeElement !== tips) throw Error('Lost focus after closing tips')
      tips.click()
      $('.exampleActions .primary').click()
      // This window never becomes key. Check the DOM target independently of :focus styling.
      if (document.activeElement !== $('#knob-2')) throw Error('Expected Count slider, got ' + document.activeElement.outerHTML.slice(0,120))
      if (!$('#undo').disabled) throw Error('Viewing an example created an edit')
      document.querySelector('.addFx').click()
      document.querySelector('.chooser .tile').click()
      if (document.querySelector('.audition .apply').disabled) throw Error('No preview')
      document.querySelector('.audition .apply').click()
      document.querySelector('#undo').click()
      document.querySelector('#share').click()
      const link = document.querySelector('#sheet textarea').value
      if (!link.startsWith('https://prism.voxelmud.com/#m6~')) throw Error('No public link')
      document.querySelector('#sheet .switch button:last-child').click()
      const code = document.querySelector('#sheet textarea').value
      if (link.split('#')[1] !== code) throw Error('No offline code')
      $('#captureScene').click()
      const take = async () => {
        await wait(()=>$('#captureStart:enabled'), 'No live preview')
        $('#captureStart').click()
        await wait(()=>$('#captureSave'), 'No capture')
        const media = $('#capturePreview')
        await wait(()=>media.naturalWidth || media.readyState >= 2, 'Preview could not decode')
        const probe = document.createElement('canvas').getContext('2d')
        probe.drawImage(media, 0, 0, 32, 32)
        if (new Set(probe.getImageData(0, 0, 32, 32).data).size < 12) throw Error('Blank capture')
        $('#captureSave').click()
        await wait(()=>$('#captureStatus').textContent.includes('Saved on'), 'Export bridge')
      }
      await take()
      $('#captureAgain').click()
      const video = !$('#captureVideo').disabled
      if (video) {
        $('#captureVideo').click()
        $('#captureLength').value = '3'
        await take()
      }
      return [isSecureContext,!!navigator.gpu,!!navigator.mediaDevices,'Make examples, focus, preview, undo and share',code.length,
        video ? 'PNG and video' : 'PNG only']
      """, arguments: [:], in: nil, in: .page
    ) { result in
      switch result {
      case .success(let value):
        print("WebKit launch and source UI", value)
        exit(0)
      case .failure(let error):
        print(error)
        exit(1)
      }
    }
  }
}
if CommandLine.arguments.count == 3 && CommandLine.arguments[1] == "--test-share" {
  let original = try String(
    contentsOf: Bundle.main.url(forResource: "Prism", withExtension: "html")!, encoding: .utf8)
  precondition(sharedPage(original, "abc\"<script>") == nil)
  guard let output = sharedPage(original, CommandLine.arguments[2]) else { exit(1) }
  FileHandle.standardOutput.write(Data(output.utf8))
  exit(0)
}
if CommandLine.arguments.contains("--test-meter") {
  WindowBuffer.test()
  exit(0)
}
let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(delegate.test ? .accessory : .regular)
app.run()
