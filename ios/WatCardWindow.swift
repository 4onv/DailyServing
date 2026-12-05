import UIKit
import WebKit

@MainActor
final class WatCardWindow: NSObject, WKNavigationDelegate, WKUIDelegate {
    private let root = URL(string: "https://secure.touchnet.net/C22566_oneweb/")!
    private weak var planner: WKWebView?
    private var portal: WKWebView?
    private var sheet: UINavigationController?
    private var id = "", phase = "", reader = ""
    private var range = [String: String]()
    private var expected: URL?
    private var reading = false

    func command(_ url: URL, from planner: WKWebView) {
        let params = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ key: String) -> String? { params.first { $0.name == key }?.value }
        guard let key = value("id"), key.range(of: "^[a-f0-9]{32}$", options: .regularExpression) != nil,
              let action = value("action") else { return }
        if action == "open" {
            close()
            self.planner = planner
            id = key
            phase = "login"
            range = ["start":value("start") ?? "", "end":value("end") ?? ""]
            guard let source = Bundle.main.url(forResource: "watcard-page", withExtension: "js"),
                  let script = try? String(contentsOf: source, encoding: .utf8),
                  let presenter = planner.window?.rootViewController, presenter.presentedViewController == nil else {
                send("failure"); return
            }
            reader = script.replacingOccurrences(of: "export async function", with: "async function")
            let config = WKWebViewConfiguration()
            config.websiteDataStore = .nonPersistent()
            let web = WKWebView(frame: .zero, configuration: config)
            portal = web
            web.navigationDelegate = self
            web.uiDelegate = self
            let content = UIViewController()
            content.view = web
            content.title = root.host
            content.navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .cancel, target: self, action: #selector(cancel))
            let nav = UINavigationController(rootViewController: content)
            nav.modalPresentationStyle = .fullScreen
            sheet = nav
            presenter.present(nav, animated: true)
            web.load(URLRequest(url: root))
        } else if key == id {
            if action == "close" { close(); return }
            guard action == "balance" || action == "history", let web = portal else { return }
            phase = action
            reading = false
            let target = root.appendingPathComponent(action == "balance" ? "Deposit" : "TransactionHistory/Transactions")
            expected = target
            web.load(URLRequest(url: target))
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.scheme == "https" ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if action.targetFrame == nil && action.request.url?.scheme == "https" { webView.load(action.request) }
        return nil
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        if webView === portal { sheet?.topViewController?.title = webView.url?.host }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === portal, let url = webView.url, url.scheme == "https", url.host == root.host,
              url.user == nil, url.password == nil, url.port == nil || url.port == 443 else { return }
        let path = url.path.trimmingCharacters(in: CharacterSet(charactersIn: "/")).lowercased()
        if phase == "login", path == "c22566_oneweb/account/dashboard" { send("ready"); return }
        guard let expected = expected, !reading, path == String(expected.path.dropFirst()).lowercased() else { return }
        reading = true
        let kind = phase
        webView.callAsyncJavaScript(reader + "\nreturn await readWatCardView(kind, range);",
            arguments: ["kind":kind, "range":range], in: nil, in: .defaultClient) { [weak self, weak webView] result in
            guard let self = self, let web = webView, web === self.portal, kind == self.phase else { return }
            if case .success(let data) = result { self.send(kind, data: data) }
            else { self.send(kind) }
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if webView === portal && (error as NSError).code != NSURLErrorCancelled { send("failure") }
    }

    private func send(_ kind: String, data: Any = NSNull()) {
        guard planner?.url?.absoluteString == "dailyserving://dailyserving.local/index.html" else { return }
        planner?.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('dailyserving:watcard',{detail:message}));",
            arguments: ["message":["id":id, "kind":kind, "data":data] as [String:Any]], in: nil, in: .page, completionHandler: nil)
    }
    @objc private func cancel() { send("cancel"); close() }
    func close() {
        portal?.navigationDelegate = nil
        portal?.stopLoading()
        sheet?.dismiss(animated: false)
        portal = nil
        sheet = nil
        expected = nil
        id = ""
    }
}
