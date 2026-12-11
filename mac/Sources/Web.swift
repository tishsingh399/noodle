import AppKit
import WebKit

/// Notes live in a file, not in browser storage: no 5 MB cap, and clearing website data can't wipe them.
@MainActor final class Store {
    let dir: URL
    var file: URL { dir.appendingPathComponent("notes.json") }
    private(set) var text: String?
    private var dirty = false
    private var pending: DispatchWorkItem?
    private var backedUp = false
    private var warned = false

    init(dir: URL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("Noodle", isDirectory: true)) {
        self.dir = dir
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        text = try? String(contentsOf: file, encoding: .utf8)
    }

    /// Saves are written after a short pause, so typing doesn't rewrite the file on every key.
    func save(_ s: String) {
        text = s
        dirty = true
        pending?.cancel()
        let work = DispatchWorkItem { [weak self] in MainActor.assumeIsolated { self?.flush() } }
        pending = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4, execute: work)
    }

    func flush() {
        pending?.cancel()
        pending = nil
        guard dirty, let text else { return }
        do {
            // The first save of each launch keeps the previous file as notes.backup.json.
            if !backedUp, FileManager.default.fileExists(atPath: file.path) {
                let backup = dir.appendingPathComponent("notes.backup.json")
                try? FileManager.default.removeItem(at: backup)
                try? FileManager.default.copyItem(at: file, to: backup)
            }
            backedUp = true
            try text.write(to: file, atomically: true, encoding: .utf8)
            dirty = false
        } catch {
            guard !warned else { return }
            warned = true
            let a = NSAlert()
            a.messageText = "Noodle couldn't save your notes"
            a.informativeText = "\(error.localizedDescription)\n\nKeep Noodle open and use Import & export › Back up everything."
            a.runModal()
        }
    }
}

/// Runs before the page's own scripts. The app's storage key reads and writes the file through the Mac app;
/// every other key stays in the web view's own storage.
func storageShim(_ saved: String?) -> String {
    let literal = saved.flatMap { try? String(data: JSONEncoder().encode($0), encoding: .utf8) } ?? "null"
    return """
    (() => {
      const KEY = "notes-app:v1";
      let saved = \(literal);
      const get = Storage.prototype.getItem, set = Storage.prototype.setItem;
      Storage.prototype.getItem = function (k) { return this === localStorage && k === KEY ? saved : get.call(this, k); };
      Storage.prototype.setItem = function (k, v) {
        if (this === localStorage && k === KEY) { saved = String(v); webkit.messageHandlers.save.postMessage(saved); }
        else set.call(this, k, v);
      };
      document.documentElement.classList.add("native");
    })();
    """
}

/// Serves the static Noodle build from inside the app at noodle://app/.
final class Files: NSObject, WKURLSchemeHandler {
    let root: URL
    init(root: URL) { self.root = root.standardizedFileURL }

    /// The file for a request path, or nil if it's missing or outside the bundle.
    func resolve(_ path: String) -> URL? {
        var p = path.isEmpty ? "/" : path
        if p.hasSuffix("/") { p += "index.html" }
        var url = root.appendingPathComponent(String(p.dropFirst())).standardizedFileURL
        if !FileManager.default.fileExists(atPath: url.path), url.pathExtension.isEmpty { url.appendPathExtension("html") }
        guard url.path.hasPrefix(root.path + "/"), FileManager.default.fileExists(atPath: url.path) else { return nil }
        return url
    }

    static func mime(_ ext: String) -> String {
        switch ext {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript"
        case "css": return "text/css"
        case "json", "webmanifest": return "application/json"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "woff2": return "font/woff2"
        case "txt": return "text/plain; charset=utf-8"
        default: return "application/octet-stream"
        }
    }

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let req = task.request.url else { return }
        guard let url = resolve(req.path), let data = try? Data(contentsOf: url) else {
            task.didReceive(HTTPURLResponse(url: req, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!)
            task.didReceive(Data())
            task.didFinish()
            return
        }
        task.didReceive(HTTPURLResponse(url: req, statusCode: 200, httpVersion: "HTTP/1.1",
                                        headerFields: ["Content-Type": Files.mime(url.pathExtension), "Content-Length": "\(data.count)"])!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}
}
