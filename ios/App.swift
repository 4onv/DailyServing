import SwiftUI
import WebKit
import CoreLocation
import UniformTypeIdentifiers

@main
struct DailyServingApp: App {
    var body: some Scene {
        WindowGroup { PlannerView().background(Color(red: 1, green: 0.97, blue: 0.98)) }
    }
}

struct PlannerView: UIViewRepresentable {
    func makeCoordinator() -> Browser { Browser(campusLocation: CampusLocation()) }
    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(context.coordinator, forURLScheme: "dailyserving")
        configuration.userContentController.addScriptMessageHandler(context.coordinator.campusLocation,
                                                                    contentWorld: .page, name: "campusLocation")
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsBackForwardNavigationGestures = true
        web.load(URLRequest(url: URL(string: "dailyserving://dailyserving.local/index.html")!))
        return web
    }
    func updateUIView(_ web: WKWebView, context: Context) {}
    static func dismantleUIView(_ web: WKWebView, coordinator: Browser) {
        coordinator.watCard.close()
        coordinator.campusLocation.cancel()
        web.configuration.userContentController.removeScriptMessageHandler(forName: "campusLocation", contentWorld: .page)
    }
}

// Core Location supplies a single fix for the planner's local WKURLSchemeHandler page.
@MainActor
final class CampusLocation: NSObject, WKScriptMessageHandlerWithReply, @preconcurrency CLLocationManagerDelegate {
    private var manager: CLLocationManager?
    private var reply: (@MainActor @Sendable (Any?, String?) -> Void)?
    private var deadline: Timer?

    override init() {
        super.init()
        NotificationCenter.default.addObserver(self, selector: #selector(cancel),
            name: UIApplication.didEnterBackgroundNotification, object: nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        let planner = URL(string: "dailyserving://dailyserving.local/index.html")!
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url == planner,
              message.webView?.url == planner, message.body as? String == "locate",
              UIApplication.shared.applicationState == .active, reply == nil else {
            replyHandler(["code": 2], nil)
            return
        }
        let locator = CLLocationManager()
        manager = locator
        reply = replyHandler
        locator.desiredAccuracy = kCLLocationAccuracyBest
        locator.delegate = self
        if locator.authorizationStatus == .notDetermined {
            locator.requestWhenInUseAuthorization()
        } else {
            locationManagerDidChangeAuthorization(locator)
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard manager === self.manager else { return }
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways:
            guard deadline == nil else { return }
            deadline = Timer.scheduledTimer(timeInterval: 15, target: self,
                                           selector: #selector(timedOut(_:)), userInfo: nil, repeats: false)
            manager.requestLocation()
        case .denied, .restricted:
            finish(["code": 1])
        case .notDetermined:
            break
        @unknown default:
            finish(["code": 2])
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard manager === self.manager else { return }
        guard let fix = locations.last, fix.horizontalAccuracy >= 0,
              CLLocationCoordinate2DIsValid(fix.coordinate), abs(fix.timestamp.timeIntervalSinceNow) <= 60 else {
            finish(["code": 2])
            return
        }
        finish(["latitude": fix.coordinate.latitude, "longitude": fix.coordinate.longitude, "accuracy": fix.horizontalAccuracy])
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard manager === self.manager else { return }
        let code = (error as? CLError)?.code == .denied ? 1 : 2
        finish(["code": code])
    }

    @objc private func timedOut(_ timer: Timer) { finish(["code": 3]) }
    @objc func cancel() { finish(["code": 2]) }

    private func finish(_ result: [String: Any]) {
        deadline?.invalidate()
        deadline = nil
        manager?.delegate = nil
        manager?.stopUpdatingLocation()
        manager = nil
        let callback = reply
        reply = nil
        callback?(result, nil)
    }
}

final class Browser: NSObject, WKNavigationDelegate, WKUIDelegate, WKURLSchemeHandler, URLSessionTaskDelegate {
    let campusLocation: CampusLocation
    init(campusLocation: CampusLocation) {
        self.campusLocation = campusLocation
        super.init()
    }
    private var pending = [ObjectIdentifier: URLSessionDataTask]()
    @MainActor lazy var watCard = WatCardWindow()
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 12
        return URLSession(configuration: config, delegate: self, delegateQueue: .main)
    }()

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if url.scheme == "dailyserving" && url.host == "dailyserving.local" && url.path == "/connect-watcard" {
            decisionHandler(.cancel)
            if action.sourceFrame.isMainFrame && action.targetFrame?.isMainFrame == true && webView.url?.absoluteString == "dailyserving://dailyserving.local/index.html" {
                watCard.command(url, from: webView)
            }
            return
        }
        if url.scheme == "dailyserving" && url.host == "dailyserving.local" {
            decisionHandler(.allow)
        } else {
            if url.scheme == "https" && action.navigationType == .linkActivated { openExternalPage(url, from: webView) }
            decisionHandler(.cancel)
        }
    }

    // A source link using target="_blank" must open outside the app.
    func webView(_ webView: WKWebView, createWebViewWith config: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.scheme == "https" { openExternalPage(url, from: webView) }
        return nil
    }

    @MainActor
    private func openExternalPage(_ url: URL, from webView: WKWebView) {
        UIApplication.shared.open(url, options: [:]) { [weak webView] opened in
            guard !opened, let presenter = webView?.window?.rootViewController,
                  presenter.presentedViewController == nil else { return }
            let alert = UIAlertController(title: "Browser unavailable",
                message: "Copy the link to open \(url.host ?? "this page") in a browser.", preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Copy link", style: .default) { _ in
                UIPasteboard.general.string = url.absoluteString
            })
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
            presenter.present(alert, animated: true)
        }
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "dailyserving.local", task.request.httpMethod == "GET" else {
            task.didFailWithError(URLError(.unsupportedURL)); return
        }
        if url.path.hasPrefix("/waterloo/") { loadWaterloo(url, into: task); return }
        let root = Bundle.main.bundleURL.appendingPathComponent("www", isDirectory: true)
        let file = root.appendingPathComponent(url.path == "/" ? "index.html" : url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let bytes = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist)); return
        }
        let types = ["js":"text/javascript", "mjs":"text/javascript", "json":"application/json", "woff2":"font/woff2"]
        let mime = types[file.pathExtension] ?? UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        send(bytes, type: mime, url: url, into: task)
    }

    private func send(_ bytes: Data, type: String, url: URL, into task: WKURLSchemeTask) {
        let headers = ["Content-Type": type, "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(bytes)
        task.didFinish()
    }

    private func loadWaterloo(_ localURL: URL, into task: WKURLSchemeTask) {
        let path = String(localURL.path.dropFirst("/waterloo".count))
        let query = localURL.query ?? ""
        let menu = path == "/food-services/daily-menu" && query.range(of: #"^date=\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil
        let reference = ["/food-services/locations-and-hours", "/important-dates/undergraduate/2026-2027/final-examinations-end"].contains(path) && query.isEmpty
        guard menu || reference, let remote = URL(string: "https://uwaterloo.ca" + path + (query.isEmpty ? "" : "?" + query)) else {
            task.didFailWithError(URLError(.badURL)); return
        }
        let key = ObjectIdentifier(task)
        let request = session.dataTask(with: remote) { [weak self] data, response, error in
            guard let self = self, self.pending.removeValue(forKey: key) != nil else { return }
            guard let bytes = data, bytes.count <= 4_000_000,
                  (response as? HTTPURLResponse)?.statusCode == 200 else {
                task.didFailWithError(error ?? URLError(.badServerResponse)); return
            }
            self.send(bytes, type: "text/plain", url: localURL, into: task)
        }
        pending[key] = request
        request.resume()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        pending.removeValue(forKey: ObjectIdentifier(task))?.cancel()
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
