import AppKit
import Carbon
import WebKit

@main
enum Main {
    static func main() {
        if CommandLine.arguments.contains("--selftest") { MainActor.assumeIsolated { SelfTest.run() } }
        let app = NSApplication.shared
        let delegate = MainActor.assumeIsolated { AppDelegate() }
        app.delegate = delegate
        app.run()
    }
}

/// Noodle in a Mac window: the web app runs inside, notes are saved to a file, and ⌃⌥N jots into today's note from anywhere.
@MainActor final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate {
    static weak var shared: AppDelegate?
    let store = Store()
    var window: NSWindow!
    var web: WKWebView!
    var status: NSStatusItem!
    var capture: Capture!
    var hotKey: EventHotKeyRef?
    var shownOnce = false

    func applicationDidFinishLaunching(_ note: Notification) {
        AppDelegate.shared = self
        let root = Bundle.main.resourceURL!.appendingPathComponent("web")
        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(Files(root: root), forURLScheme: "noodle")
        cfg.userContentController.add(self, name: "save")
        cfg.userContentController.addUserScript(WKUserScript(source: storageShim(store.text), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.uiDelegate = self

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Noodle"
        window.minSize = NSSize(width: 760, height: 480)
        window.isReleasedWhenClosed = false // closing hides it; the notes keep running for quick capture
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("Noodle")
        web.load(URLRequest(url: URL(string: "noodle://app/")!))

        buildMenus()
        buildStatusItem()
        capture = Capture { [weak self] text in self?.send(capture: text) }
        registerHotKey()
    }

    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool {
        showWindow()
        return true
    }

    func applicationWillTerminate(_ note: Notification) { store.flush() }

    // MARK: Talking to the page

    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "save", let s = message.body as? String, s.hasPrefix("{") { store.save(s) }
    }

    /// Menu commands press the same keys the web app already listens for.
    func press(_ key: String) {
        web.evaluateJavaScript("window.dispatchEvent(new KeyboardEvent('keydown', {\(key), bubbles: true}))")
    }

    func send(capture text: String) {
        guard let json = try? String(data: JSONEncoder().encode(text), encoding: .utf8) else { return }
        web.evaluateJavaScript("window.dispatchEvent(new CustomEvent('noodle:capture', {detail: \(json)}))")
    }

    @objc func showWindow() {
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
    }
    @objc func newNote() { showWindow(); press("altKey: true, code: 'KeyN', key: 'n'") }
    @objc func todaysNote() { showWindow(); press("altKey: true, code: 'KeyD', key: 'd'") }
    @objc func findAnything() { showWindow(); press("metaKey: true, key: 'k'") }
    @objc func focusMode() { press("metaKey: true, key: '\\\\'") }
    @objc func quickNote() { capture.show() }

    // MARK: Navigation, downloads, dialogs

    func webView(_ w: WKWebView, didFinish nav: WKNavigation!) {
        if !shownOnce { shownOnce = true; showWindow() } // after the first paint, so there's no white flash
    }

    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { return decisionHandler(.download) }
        if let url = action.request.url, ["http", "https", "mailto"].contains(url.scheme ?? "") {
            NSWorkspace.shared.open(url)
            return decisionHandler(.cancel)
        }
        if action.targetFrame?.isMainFrame == true, action.request.url?.scheme == "noodle", shownOnce {
            // A reload must start from the notes as they are now, not as they were at launch.
            store.flush()
            let ucc = w.configuration.userContentController
            ucc.removeAllUserScripts()
            ucc.addUserScript(WKUserScript(source: storageShim(store.text), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        decisionHandler(.allow)
    }

    func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ w: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    /// Exports and backups ask where to save, like any Mac app; the Save panel also grants access to that folder.
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping @MainActor (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        panel.beginSheetModal(for: window) { r in
            guard r == .OK, let url = panel.url else { return completionHandler(nil) }
            try? FileManager.default.removeItem(at: url) // the panel already asked before replacing
            completionHandler(url)
        }
    }

    func download(_ download: WKDownload, didFailWithError error: any Error, resumeData: Data?) {
        if (error as NSError).code != NSURLErrorCancelled { alert("The file wasn't saved", error.localizedDescription) }
    }

    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { NSWorkspace.shared.open(url) } // links open in the browser
        return nil
    }

    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor () -> Void) {
        alert(message, nil)
        completionHandler()
    }

    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor (Bool) -> Void) {
        let a = NSAlert()
        a.messageText = message
        a.addButton(withTitle: "OK")
        a.addButton(withTitle: "Cancel")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }

    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = p.allowsMultipleSelection
        panel.canChooseDirectories = p.allowsDirectories
        panel.canChooseFiles = !p.allowsDirectories
        panel.beginSheetModal(for: window) { r in completionHandler(r == .OK ? panel.urls : nil) }
    }

    func alert(_ title: String, _ info: String?) {
        let a = NSAlert()
        a.messageText = title
        if let info { a.informativeText = info }
        a.runModal()
    }

    // MARK: Menus, menu bar icon, global shortcut

    func buildMenus() {
        let main = NSMenu()
        func menu(_ title: String, _ items: [NSMenuItem]) {
            let m = NSMenu(title: title)
            items.forEach(m.addItem)
            let holder = NSMenuItem()
            holder.submenu = m
            main.addItem(holder)
        }
        func item(_ title: String, _ action: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
            i.keyEquivalentModifierMask = mods
            return i
        }
        menu("Noodle", [
            item("About Noodle", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
            .separator(),
            item("Hide Noodle", #selector(NSApplication.hide(_:)), "h"),
            item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item("Show All", #selector(NSApplication.unhideAllApplications(_:))),
            .separator(),
            item("Quit Noodle", #selector(NSApplication.terminate(_:)), "q"),
        ])
        menu("File", [
            item("New Note", #selector(newNote), "n"),
            item("Today's Note", #selector(todaysNote), "t"),
            item("Quick Note…", #selector(quickNote), "n", [.control, .option]),
            .separator(),
            item("Close Window", #selector(NSWindow.performClose(_:)), "w"),
        ])
        menu("Edit", [
            item("Undo", Selector(("undo:")), "z"),
            item("Redo", Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item("Cut", #selector(NSText.cut(_:)), "x"),
            item("Copy", #selector(NSText.copy(_:)), "c"),
            item("Paste", #selector(NSText.paste(_:)), "v"),
            item("Select All", #selector(NSText.selectAll(_:)), "a"),
        ])
        menu("View", [
            item("Find Anything", #selector(findAnything), "k"),
            item("Focus Mode", #selector(focusMode), "\\"),
            .separator(),
            item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ])
        menu("Window", [
            item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Zoom", #selector(NSWindow.performZoom(_:))),
            .separator(),
            item("Noodle", #selector(showWindow), "0"),
        ])
        // No targets needed: nil-target actions travel the responder chain, which ends at this delegate.
        NSApp.mainMenu = main
    }

    func buildStatusItem() {
        status = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        status.button?.image = noodleGlyph()
        status.button?.toolTip = "Noodle"
        let m = NSMenu()
        let quick = NSMenuItem(title: "Quick Note…", action: #selector(quickNote), keyEquivalent: "n")
        quick.keyEquivalentModifierMask = [.control, .option]
        for i in [quick, NSMenuItem(title: "Today's Note", action: #selector(todaysNote), keyEquivalent: ""),
                  NSMenuItem(title: "Open Noodle", action: #selector(showWindow), keyEquivalent: "")] {
            i.target = self
            m.addItem(i)
        }
        m.addItem(.separator())
        m.addItem(NSMenuItem(title: "Quit Noodle", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
        status.menu = m
    }

    /// ⌃⌥N from any app. Carbon hot keys need no Accessibility permission.
    func registerHotKey() {
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in
            DispatchQueue.main.async { MainActor.assumeIsolated { AppDelegate.shared?.quickNote() } }
            return noErr
        }, 1, &spec, nil, nil)
        RegisterEventHotKey(UInt32(kVK_ANSI_N), UInt32(controlKey | optionKey), EventHotKeyID(signature: OSType(0x4E4F4F44), id: 1),
                            GetApplicationEventTarget(), 0, &hotKey)
    }
}

/// The Noodle squiggle, drawn from the logo's path, as a menu bar template image.
func noodleGlyph() -> NSImage {
    let s: CGFloat = 18 / 133
    func p(_ x: CGFloat, _ y: CGFloat) -> NSPoint { NSPoint(x: (x - 138) * s, y: (164 - y) * s + 2.5) }
    let img = NSImage(size: NSSize(width: 18, height: 17), flipped: false) { _ in
        let b = NSBezierPath()
        b.move(to: p(140.5, 131))
        let curves: [[CGFloat]] = [
            [152.5, 131, 149.5, 79, 172.5, 79], [195.5, 79, 192.5, 135, 204.5, 135], [216.5, 135, 213.5, 79, 236.5, 79],
            [259.5, 79, 256.5, 131, 268.5, 131],
        ]
        for c in curves { b.curve(to: p(c[4], c[5]), controlPoint1: p(c[0], c[1]), controlPoint2: p(c[2], c[3])) }
        b.line(to: p(268.5, 157))
        for c: [CGFloat] in [[245.5, 157, 248.5, 105, 236.5, 105], [224.5, 105, 227.5, 161, 204.5, 161],
                             [181.5, 161, 184.5, 105, 172.5, 105], [160.5, 105, 163.5, 157, 140.5, 157]] {
            b.curve(to: p(c[4], c[5]), controlPoint1: p(c[0], c[1]), controlPoint2: p(c[2], c[3]))
        }
        b.close()
        NSColor.black.setFill()
        b.fill()
        return true
    }
    img.isTemplate = true
    return img
}

/// The quick-note bar: a floating field that drops a line into today's note without bringing Noodle forward.
final class CapturePanel: NSPanel {
    override var canBecomeKey: Bool { true }
}

@MainActor final class Capture: NSObject, NSTextFieldDelegate {
    let panel = CapturePanel(contentRect: NSRect(x: 0, y: 0, width: 580, height: 60),
                             styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    let field = NSTextField()
    let hint = "Add to today's note   ·   [] makes a to-do"
    let onSubmit: (String) -> Void
    var clickAway: Any?

    init(onSubmit: @escaping (String) -> Void) {
        self.onSubmit = onSubmit
        super.init()
        panel.level = .floating
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.isMovableByWindowBackground = true
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        let fx = NSVisualEffectView(frame: panel.contentLayoutRect)
        fx.material = .popover
        fx.state = .active
        fx.wantsLayer = true
        fx.layer?.cornerRadius = 16
        fx.layer?.masksToBounds = true
        let glyph = NSImageView(frame: NSRect(x: 18, y: 21, width: 22, height: 20))
        glyph.image = noodleGlyph()
        glyph.contentTintColor = .secondaryLabelColor
        field.frame = NSRect(x: 50, y: 15, width: 510, height: 30)
        field.isBordered = false
        field.drawsBackground = false
        field.focusRingType = .none
        field.font = .systemFont(ofSize: 20)
        field.placeholderString = hint
        field.delegate = self
        fx.addSubview(glyph)
        fx.addSubview(field)
        panel.contentView = fx
    }

    func show() {
        let screen = NSScreen.main?.visibleFrame ?? .zero
        panel.setFrameOrigin(NSPoint(x: screen.midX - 290, y: screen.minY + screen.height * 0.72))
        field.stringValue = ""
        field.placeholderString = hint
        panel.makeKeyAndOrderFront(nil)
        panel.makeFirstResponder(field)
        // A click in any other app puts the bar away. (Losing key focus alone doesn't: that can happen as it opens.)
        if clickAway == nil {
            clickAway = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { _ in
                MainActor.assumeIsolated { AppDelegate.shared?.capture.hide() }
            }
        }
    }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy sel: Selector) -> Bool {
        if sel == #selector(NSResponder.insertNewline(_:)) {
            let text = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else { hide(); return true }
            onSubmit(text)
            field.stringValue = ""
            field.placeholderString = "Added to today's note ✓"
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in self?.hide() }
            return true
        }
        if sel == #selector(NSResponder.cancelOperation(_:)) { hide(); return true }
        return false
    }

    func hide() {
        panel.orderOut(nil)
        if let clickAway { NSEvent.removeMonitor(clickAway) }
        clickAway = nil
    }
}

/// `Noodle --selftest`: checks the bundled site, the file server's path guard and saving, then exits.
@MainActor enum SelfTest {
    static func run() {
        func check(_ ok: Bool, _ what: String) {
            if !ok { print("FAIL: \(what)"); exit(1) }
        }
        let root = Bundle.main.resourceURL!.appendingPathComponent("web")
        let files = Files(root: root)
        check(files.resolve("/")?.lastPathComponent == "index.html", "serves index.html")
        check(files.resolve("/../Info.plist") == nil, "stays inside the bundle")
        check(files.resolve("/nope.js") == nil, "missing file is a 404")
        check(Files.mime("js") == "text/javascript", "JavaScript MIME type")
        check(storageShim("a\"</script>").contains(#""a\"<\/script>""#) || storageShim("a\"</script>").contains(#""a\"</script>""#), "shim escapes saved text")
        check(storageShim(nil).contains("let saved = null;"), "shim with no saved notes")

        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("noodle-selftest-\(UUID().uuidString)")
        let store = Store(dir: dir)
        check(store.text == nil, "fresh store is empty")
        store.save("{\"a\":1}")
        store.flush()
        store.save("{\"a\":2}")
        store.flush()
        check(Store(dir: dir).text == "{\"a\":2}", "saved notes read back")
        try? FileManager.default.removeItem(at: dir)
        print("Self-test passed")
        exit(0)
    }
}
