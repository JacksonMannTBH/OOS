import UIKit
import Capacitor

@objc(OOSRideSharePlugin)
public class RideSharePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OOSRideSharePlugin"
    public let jsName = "OOSRideShare"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareImage", returnType: CAPPluginReturnPromise)
    ]
    private var sharing = false

    @objc func shareImage(_ call: CAPPluginCall) {
        guard let base64 = call.getString("base64"), base64.utf8.count <= 10_666_668,
              let data = Data(base64Encoded: base64), !data.isEmpty, data.count <= 8_000_000,
              data.starts(with: [137, 80, 78, 71, 13, 10, 26, 10]),
              let image = UIImage(data: data), image.size.width == 1080,
              image.size.height == 1920 || image.size.height == 1350 else {
            call.reject("Could not read the ride image. Please create it again.")
            return
        }
        DispatchQueue.main.async {
            guard !self.sharing, let controller = self.bridge?.viewController,
                  controller.view.window != nil, controller.presentedViewController == nil else {
                call.reject("Please close other dialogs and try sharing again.")
                return
            }
            let file = FileManager.default.temporaryDirectory
                .appendingPathComponent("oos-ride-\(UUID().uuidString).png")
            do { try data.write(to: file, options: .atomic) }
            catch { call.reject("Could not prepare the ride image. Please try again."); return }

            let activity = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            activity.popoverPresentationController?.sourceView = controller.view
            activity.popoverPresentationController?.sourceRect = CGRect(
                x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 1, height: 1)
            activity.popoverPresentationController?.permittedArrowDirections = []
            activity.completionWithItemsHandler = { [weak self] _, completed, _, error in
                try? FileManager.default.removeItem(at: file)
                DispatchQueue.main.async {
                    self?.sharing = false
                    if let error { call.reject(error.localizedDescription) }
                    else { call.resolve(["completed": completed]) }
                }
            }
            self.sharing = true
            controller.present(activity, animated: true)
        }
    }
}
