#if os(iOS)
import SwiftUI
import UIKit
import UniformTypeIdentifiers
import Bow
import FoodienodUsaMapCore

/// Ready-to-use screen: loads the bundled USA data, then shows the map and boards.
public struct FoodienodUsaMapScreen: View {
    private let loaded: Either<UsaError, UsaData>
    private let relayBaseURL: URL

    public init(relayBaseURL: URL = URL(string: "http://127.0.0.1:4173")!) {
        loaded = UsaResources.load()
        self.relayBaseURL = relayBaseURL
    }

    public var body: some View {
        loaded.fold({ error in
            AnyView(
                Text("USA data error: \(error.message)")
                    .padding()
            )
        }, { data in
            AnyView(FoodienodUsaMapView(data: data, relayBaseURL: relayBaseURL))
        })
    }
}

/// iOS 15+ SwiftUI USA map: current location first, drill-down to addresses,
/// restaurant pins, location boards, and a public or sealed composer.
public struct FoodienodUsaMapView: View {
    @StateObject private var controller: UsaMapController
    @State private var showMediaPicker = false

    public init(data: UsaData, relayBaseURL: URL = URL(string: "http://127.0.0.1:4173")!) {
        _controller = StateObject(wrappedValue: UsaMapController(data: data, relayBaseURL: relayBaseURL))
    }

    public var body: some View {
        VStack(spacing: 4) {
            header
            searchBar
            if !controller.results.isEmpty {
                resultsList
            }
            mapArea
            boardPanel
        }
        .onAppear {
            controller.requestCurrentLocation()
        }
        .sheet(isPresented: $showMediaPicker) {
            UsaMediaPicker { data, mime in
                controller.attachMedia(bytes: data, mime: mime)
            }
        }
    }

    private var header: some View {
        HStack(spacing: 8) {
            Text(controller.breadcrumb)
                .font(.caption)
                .lineLimit(2)
            Spacer()
            Button("USA") {
                controller.showCountry()
            }
            .font(.caption.weight(.semibold))
        }
        .padding(.horizontal, 10)
    }

    private var searchBar: some View {
        HStack(spacing: 8) {
            TextField("Restaurant, city, or address", text: $controller.query)
                .textFieldStyle(.roundedBorder)
                .font(.caption)
                .autocapitalization(.none)
                .disableAutocorrection(true)
                .onSubmit {
                    controller.runSearch()
                }
            Button("Search") {
                controller.runSearch()
            }
            .font(.caption.weight(.semibold))
        }
        .padding(.horizontal, 10)
    }

    private var resultsList: some View {
        VStack(spacing: 2) {
            ForEach(Array(controller.results.prefix(4).enumerated()), id: \.offset) { _, result in
                Button("Show this address: \(result.label)") {
                    controller.selectResult(result)
                }
                .font(.caption2)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(.horizontal, 10)
    }

    private var mapArea: some View {
        ZStack {
            UsaMapRepresentable(controller: controller)
            VStack {
                HStack {
                    Button("Use my location") {
                        controller.requestCurrentLocation()
                    }
                    .font(.caption.weight(.semibold))
                    .padding(6)
                    .background(RoundedRectangle(cornerRadius: 10).fill(Color.white.opacity(0.92)))
                    Spacer()
                    VStack(spacing: 4) {
                        zoomButton("+", label: "Zoom in") {
                            let zoom = UsaRules.clampZoom((controller.cameraCommand?.zoom ?? controller.contract.view.locationZoom) + 1, controller.contract)
                            let center = controller.userLocation
                            controller.moveCamera(lng: center?.lng ?? controller.contract.view.fallbackLng, lat: center?.lat ?? controller.contract.view.fallbackLat, zoom: zoom)
                        }
                        zoomButton("−", label: "Zoom out") {
                            let zoom = UsaRules.clampZoom((controller.cameraCommand?.zoom ?? controller.contract.view.locationZoom) - 1, controller.contract)
                            let center = controller.userLocation
                            controller.moveCamera(lng: center?.lng ?? controller.contract.view.fallbackLng, lat: center?.lat ?? controller.contract.view.fallbackLat, zoom: zoom)
                        }
                    }
                    .padding(4)
                    .background(RoundedRectangle(cornerRadius: 10).fill(Color.white.opacity(0.92)))
                }
                Spacer()
            }
            .padding(8)
        }
        .frame(minHeight: 220)
    }

    private func zoomButton(_ title: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.title3.weight(.semibold))
                .frame(width: 34, height: 34)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    private var boardPanel: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text(controller.notice)
                    .font(.caption2)
                if !controller.boardId.isEmpty {
                    Text("Your location board: \(controller.boardId)")
                        .font(.caption.weight(.semibold))
                    Text("\(controller.posts.count) posts · one board per map cell (\(controller.contract.board.cellDegrees)°).")
                        .font(.caption2)
                }
                Text(controller.boardRule)
                    .font(.caption2)

                ForEach(controller.posts, id: \.id) { post in
                    postRow(post)
                }

                Text("Post to this board")
                    .font(.caption.weight(.semibold))
                Picker("Post type", selection: $controller.draftKind) {
                    Text("Note").tag(PostKind.note)
                    Text("Snapshot").tag(PostKind.snapshot)
                    Text("Video").tag(PostKind.video)
                }
                .pickerStyle(.segmented)
                .onChange(of: controller.draftKind) { newKind in
                    if newKind != .note {
                        if let media = controller.draftMedia, UsaRules.postKindForMime(media.mime, controller.contract) != newKind {
                            controller.clearMedia()
                        }
                    }
                }

                TextField(
                    controller.draftKind == .note ? "What should people nearby know?" : "Caption (optional)",
                    text: $controller.draftText
                )
                .textFieldStyle(.roundedBorder)
                .font(.caption)
                .onChange(of: controller.draftText) { value in
                    if value.count > controller.contract.board.maxTextLength {
                        controller.draftText = String(value.prefix(controller.contract.board.maxTextLength))
                    }
                }

                if controller.draftKind != .note {
                    HStack(spacing: 8) {
                        Button(controller.draftKind == .snapshot ? "Choose snapshot" : "Choose video") {
                            showMediaPicker = true
                        }
                        .font(.caption.weight(.semibold))
                        if let media = controller.draftMedia {
                            Text("\(media.size / 1024) KB \(media.mime)")
                                .font(.caption2)
                        }
                    }
                }

                Picker("Visibility", selection: $controller.draftVisibility) {
                    Text("Public").tag(PostVisibility.public)
                    Text("Zero-knowledge").tag(PostVisibility.zk)
                }
                .pickerStyle(.segmented)
                Text(
                    controller.draftVisibility == .zk
                        ? "Sealed on your device. Only people with the passphrase can open it."
                        : "Public. Stored as plaintext on the board, shared over Freenet."
                )
                .font(.caption2)

                if controller.draftVisibility == .zk {
                    SecureField("Passphrase for zero-knowledge (8+ characters)", text: $controller.draftPassphrase)
                        .textFieldStyle(.roundedBorder)
                        .font(.caption)
                    SecureField("Passphrase to open sealed posts on this board", text: $controller.openPassphrase)
                        .textFieldStyle(.roundedBorder)
                        .font(.caption)
                }

                Button(controller.posting ? "Posting…" : "Post to my board") {
                    controller.publish()
                }
                .font(.caption.weight(.semibold))
                .disabled(controller.posting)

                if !controller.status.isEmpty {
                    Text(controller.status)
                        .font(.caption2)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
        }
        .frame(maxHeight: 350)
    }

    private func publicRowText(_ post: BoardPost) -> String {
        let label: String
        switch post.kind ?? .note {
        case .note: label = "Note"
        case .snapshot: label = "Snapshot"
        case .video: label = "Video"
        }
        let body: String
        if !post.text.isEmpty {
            body = post.text
        } else if let media = post.media {
            body = "(media \(media.size / 1024) KB)"
        } else {
            body = ""
        }
        return "\(label) · \(body)"
    }

    @ViewBuilder
    private func postRow(_ post: BoardPost) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(post.visibility == .zk ? "Zero-knowledge" : "Public")
                .font(.caption.weight(.semibold))
            if post.visibility == .public {
                Text(publicRowText(post))
                    .font(.caption2)
            } else if let opened = controller.opened[post.id] {
                Text(opened.text.isEmpty ? "(no note)" : opened.text)
                    .font(.caption2)
                if let bytes = opened.mediaBytes {
                    if opened.kind == .snapshot, let image = UIImage(data: bytes) {
                        Image(uiImage: image)
                            .resizable()
                            .scaledToFit()
                            .frame(maxHeight: 160)
                            .accessibilityLabel("Opened sealed snapshot")
                    } else {
                        Text("Video opened (\(bytes.count / 1024) KB)")
                            .font(.caption2)
                    }
                }
            } else {
                Text("Sealed on the device. Enter the board passphrase to open it.")
                    .font(.caption2)
                Button(controller.openingPostId == post.id ? "Opening…" : "Open sealed post") {
                    controller.openPost(post)
                }
                .font(.caption2.weight(.semibold))
                .disabled(controller.openingPostId == post.id)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 2)
    }
}

/// Document picker for snapshots (JPEG, PNG, WebP) and short videos.
struct UsaMediaPicker: UIViewControllerRepresentable {
    let onPicked: (Data, String) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onPicked: onPicked)
    }

    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.image, .movie], asCopy: true)
        picker.delegate = context.coordinator
        picker.allowsMultipleSelection = false
        return picker
    }

    func updateUIViewController(_ uiViewController: UIDocumentPickerViewController, context: Context) {}

    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        let onPicked: (Data, String) -> Void

        init(onPicked: @escaping (Data, String) -> Void) {
            self.onPicked = onPicked
        }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
            guard let url = urls.first else { return }
            let mime = Self.mime(for: url.pathExtension.lowercased())
            guard let data = try? Data(contentsOf: url) else { return }
            onPicked(data, mime)
        }

        static func mime(for ext: String) -> String {
            switch ext {
            case "jpg", "jpeg": return "image/jpeg"
            case "png": return "image/png"
            case "webp": return "image/webp"
            case "mp4": return "video/mp4"
            case "webm": return "video/webm"
            case "mov": return "video/quicktime"
            default: return "application/octet-stream"
            }
        }
    }
}
#endif
