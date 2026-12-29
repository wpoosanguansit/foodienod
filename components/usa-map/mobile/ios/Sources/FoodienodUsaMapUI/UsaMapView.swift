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
    private let initialSampleBoardID: String?

    public init(
        relayBaseURL: URL = URL(string: "http://127.0.0.1:4173")!,
        initialSampleBoardID: String? = nil
    ) {
        loaded = UsaResources.load()
        self.relayBaseURL = relayBaseURL
        self.initialSampleBoardID = initialSampleBoardID
    }

    public var body: some View {
        loaded.fold({ error in
            AnyView(
                Text("USA data error: \(error.message)")
                    .padding()
            )
        }, { data in
            AnyView(
                FoodienodUsaMapView(
                    data: data,
                    relayBaseURL: relayBaseURL,
                    initialSampleBoardID: initialSampleBoardID
                )
            )
        })
    }
}

/// iOS 15+ SwiftUI USA map: full-screen map with a floating board panel,
/// drill-down to addresses, sample boards, and a public or sealed composer.
public struct FoodienodUsaMapView: View {
    @StateObject private var controller: UsaMapController
    @State private var showMediaPicker = false
    @State private var showMailboxPicker = false
    @State private var panelOpen = false
    @State private var showMore = false
    private let initialSampleBoardID: String?

    public init(
        data: UsaData,
        relayBaseURL: URL = URL(string: "http://127.0.0.1:4173")!,
        initialSampleBoardID: String? = nil
    ) {
        _controller = StateObject(wrappedValue: UsaMapController(data: data, relayBaseURL: relayBaseURL))
        self.initialSampleBoardID = initialSampleBoardID
    }

    public var body: some View {
        ZStack {
            UsaMapRepresentable(controller: controller)
                .ignoresSafeArea(edges: .bottom)
            VStack(spacing: 6) {
                topBar
                if !controller.results.isEmpty {
                    resultsList
                }
                Spacer()
                boardPanel
                    .sheet(isPresented: $showMailboxPicker) {
                        UsaMediaPicker { data, mime in
                            controller.attachMailboxMedia(bytes: data, mime: mime)
                        }
                    }
            }
            .padding(8)
            zoomControls
        }
        .onAppear {
            controller.requestCurrentLocation()
            if let sampleID = initialSampleBoardID {
                controller.selectSampleBoard(sampleID)
            }
        }
        .onChange(of: controller.panelRequest) { _ in
            panelOpen = true
        }
        .sheet(isPresented: $showMediaPicker) {
            UsaMediaPicker { data, mime in
                controller.attachMedia(bytes: data, mime: mime)
            }
        }
    }

    /// Floating top bar: breadcrumb, location button, and search.
    private var topBar: some View {
        VStack(spacing: 6) {
            HStack(spacing: 6) {
                Text(controller.breadcrumb)
                    .font(.caption)
                    .lineLimit(2)
                Spacer()
                Button("USA") {
                    controller.showCountry()
                }
                .font(.caption.weight(.semibold))
                Button("Use my location") {
                    controller.requestCurrentLocation()
                }
                .font(.caption.weight(.semibold))
            }
            HStack(spacing: 6) {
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
        }
        .padding(8)
        .background(RoundedRectangle(cornerRadius: 16).fill(Color.white.opacity(0.94)))
        .shadow(color: Color.black.opacity(0.12), radius: 8, x: 0, y: 2)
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
        .padding(6)
        .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.94)))
    }

    /// Zoom buttons floating at the right edge of the map.
    private var zoomControls: some View {
        VStack {
            Spacer().frame(height: 120)
            HStack {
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

    private func zoomButton(_ title: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.title3.weight(.semibold))
                .frame(width: 34, height: 34)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    private var panelTitle: String {
        if let sample = controller.viewedSample {
            return "\(sample.name) board · \(controller.viewedPosts.count) posts"
        }
        if !controller.boardId.isEmpty {
            return "Your location board · \(controller.posts.count) posts"
        }
        return "USA map"
    }

    private var boardPanel: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 8) {
                Text(panelTitle)
                    .font(.caption.weight(.semibold))
                    .lineLimit(1)
                Spacer()
                Button(panelOpen ? "Hide board" : "Show board") {
                    panelOpen.toggle()
                }
                .font(.caption.weight(.semibold))
            }
            Text(controller.notice.isEmpty ? "Tap a message-board pin on the map, or a sample chip in the board panel." : controller.notice)
                .font(.caption2)
                .lineLimit(2)
            if panelOpen {
                ScrollView {
                    VStack(alignment: .leading, spacing: 6) {
                        sampleChips
                        HStack(spacing: 6) {
                            Button(controller.panelTab == "board" ? "Board ✓" : "Board") {
                                controller.selectPanelTab("board")
                            }
                            .font(.caption2.weight(.semibold))
                            Button("Mailboxes (\(controller.mailboxes.count))") {
                                controller.selectPanelTab("mailboxes")
                            }
                            .font(.caption2.weight(.semibold))
                        }
                        if controller.panelTab == "mailboxes" {
                            mailboxPanel
                        } else if let sample = controller.viewedSample {
                            sampleBoard(sample)
                        } else {
                            ownBoard
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .frame(maxHeight: 330)
            }
        }
        .padding(10)
        .background(RoundedRectangle(cornerRadius: 18).fill(Color.white.opacity(0.95)))
        .shadow(color: Color.black.opacity(0.18), radius: 12, x: 0, y: 4)
    }

    @ViewBuilder
    private var mailboxPanel: some View {
        let cfg = controller.contract.mailbox
        let price = UsaRules.formatMicros(cfg.priceMicros, currency: cfg.currency)
        let target = controller.mailboxTargetBoard
        if target.isEmpty {
            Text("Allow location first to find this tile and its mailboxes.")
                .font(.caption2)
        } else if let opened = controller.openedMailbox {
            HStack(spacing: 6) {
                Button("← All mailboxes") {
                    controller.closeMailbox()
                }
                .font(.caption2.weight(.semibold))
                Text("\(opened.name) · \(opened.active ? "Active" : "Expired")\(controller.mailboxOwned ? " · Yours" : "")")
                    .font(.caption.weight(.semibold))
                    .lineLimit(2)
            }
            Text("\(opened.messageCount) messages · \(opened.active ? "Active until" : "Expired on") \(mailboxWhen(opened.expiresAt)) · renew \(price) / \(cfg.periodDays) days")
                .font(.caption2)
            if controller.mailboxOwned {
                Button(controller.mailboxPosting ? "Renewing…" : "Renew — \(price)") {
                    controller.renewMailbox(opened.id)
                }
                .font(.caption2.weight(.semibold))
                .disabled(controller.mailboxPosting)
            }
            if !controller.mailboxStatus.isEmpty {
                Text(controller.mailboxStatus)
                    .font(.caption2)
            }
            if controller.mailboxMessages.isEmpty {
                Text("No messages in this mailbox yet.")
                    .font(.caption2)
            }
            ForEach(controller.mailboxMessages, id: \.id) { message in
                VStack(alignment: .leading, spacing: 2) {
                    Text("Encrypted message · \(mailboxWhen(message.createdAt))")
                        .font(.caption2)
                    if let decrypted = controller.openedMailboxMessages[message.id] {
                        if !decrypted.text.isEmpty {
                            Text(decrypted.text)
                                .font(.caption)
                        }
                        if let bytes = decrypted.mediaBytes {
                            if decrypted.kind == "video" {
                                Text("Video (\(decrypted.mediaMime), \(bytes.count / 1024) KB) decrypted. Open it on the web app to play.")
                                    .font(.caption2)
                            } else if let image = UIImage(data: bytes) {
                                Image(uiImage: image)
                                    .resizable()
                                    .scaledToFit()
                                    .frame(maxHeight: 160)
                            } else {
                                Text("Image could not be shown.")
                                    .font(.caption2)
                            }
                        }
                    } else {
                        Text(controller.mailboxOwned
                            ? "Could not open this message."
                            : "Encrypted for the owner. Only the owner can open it.")
                            .font(.caption2)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(6)
                .background(RoundedRectangle(cornerRadius: 8).fill(Color(red: 0.97, green: 0.98, blue: 0.98)))
            }
            if !opened.active {
                Text("This mailbox has expired. Only a renewal by its owner accepts new messages.")
                    .font(.caption2)
            } else if !controller.mailboxInRange {
                Text("You must be within \(Int(controller.contract.board.radiusMeters)) m of this tile’s center to leave a message.")
                    .font(.caption2)
            }
            if opened.active && controller.mailboxInRange {
                TextField("Write a private message…", text: $controller.mailboxText)
                    .textFieldStyle(.roundedBorder)
                    .font(.caption)
                    .onChange(of: controller.mailboxText) { value in
                        if value.count > cfg.maxTextLength {
                            controller.mailboxText = String(value.prefix(cfg.maxTextLength))
                        }
                    }
                HStack(spacing: 6) {
                    Button("Image or video") {
                        showMailboxPicker = true
                    }
                    .font(.caption2.weight(.semibold))
                    if let media = controller.mailboxMedia {
                        Text("\(media.size / 1024) KB \(media.mime)")
                            .font(.caption2)
                        Button("Clear") {
                            controller.clearMailboxMedia()
                        }
                        .font(.caption2.weight(.semibold))
                    }
                }
                Button(controller.mailboxPosting ? "Encrypting…" : "Send encrypted message") {
                    controller.sendMailboxMessage()
                }
                .font(.caption.weight(.semibold))
                .disabled(controller.mailboxPosting)
                Text("Encrypted on your device for the mailbox owner. Only the owner can open it.")
                    .font(.caption2)
            }
        } else {
            Text("Mailboxes on this tile · \(target)")
                .font(.caption.weight(.semibold))
            TextField("New mailbox name (e.g. Sam’s tips)", text: $controller.mailboxName)
                .textFieldStyle(.roundedBorder)
                .font(.caption)
                .onChange(of: controller.mailboxName) { value in
                    if value.count > cfg.maxNameLength {
                        controller.mailboxName = String(value.prefix(cfg.maxNameLength))
                    }
                }
            HStack(spacing: 8) {
                Button(controller.mailboxPosting ? "Paying…" : "Create & pay \(price)") {
                    controller.createMailbox()
                }
                .font(.caption2.weight(.semibold))
                .disabled(controller.mailboxPosting)
                if let wallet = controller.mailboxWallet {
                    Text("Wallet: \(UsaRules.formatMicros(wallet.balanceMicros, currency: wallet.currency))")
                        .font(.caption2)
                }
            }
            if let wallet = controller.mailboxWallet {
                let funding = wallet.funding
                Text(funding.real ? "Card payments via \(funding.label)." : funding.label)
                    .font(.caption2)
                if !funding.topUpOptions.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(funding.topUpOptions.indices, id: \.self) { index in
                            let option = funding.topUpOptions[index]
                            Button("Add \(option.label)") {
                                controller.topUpWallet(amountMicros: option.amountMicros) { url in
                                    if let link = URL(string: url) { UIApplication.shared.open(link) }
                                }
                            }
                            .font(.caption2.weight(.semibold))
                            .disabled(controller.mailboxPosting)
                        }
                    }
                }
            }
            Text("A mailbox costs \(price) / \(cfg.periodDays) days from your wallet and must be renewed to stay active. Anyone within \(Int(controller.contract.board.radiusMeters)) m of this tile can leave an encrypted text, image, or video for its owner.")
                .font(.caption2)
            if !controller.mailboxStatus.isEmpty {
                Text(controller.mailboxStatus)
                    .font(.caption2)
            }
            if controller.mailboxes.isEmpty {
                Text("No mailboxes on this tile yet. Create the first one.")
                    .font(.caption2)
            }
            ForEach(controller.mailboxes, id: \.id) { box in
                let mine = controller.mailboxOwnerKey != nil && box.ownerKey == controller.mailboxOwnerKey
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(box.name) · \(box.active ? "Active" : "Expired")\(mine ? " · Yours" : "")")
                        .font(.caption.weight(.semibold))
                    Text("\(box.messageCount) messages · \(box.active ? "Active until" : "Expired on") \(mailboxWhen(box.expiresAt))")
                        .font(.caption2)
                    HStack(spacing: 6) {
                        Button(box.active && controller.mailboxInRange ? "Open / leave message" : "Open messages") {
                            controller.openMailbox(box.id)
                        }
                        .font(.caption2.weight(.semibold))
                        if mine {
                            Button("Renew — \(price)") {
                                controller.renewMailbox(box.id)
                            }
                            .font(.caption2.weight(.semibold))
                            .disabled(controller.mailboxPosting)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(6)
                .background(RoundedRectangle(cornerRadius: 8).fill(mine ? Color(red: 1, green: 0.98, blue: 0.94) : Color.white))
            }
        }
    }

    private func mailboxWhen(_ timestamp: Int64) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "UTC")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: Date(timeIntervalSince1970: Double(timestamp) / 1000)) + " UTC"
    }

    private var sampleChips: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Sample boards")
                .font(.caption2.weight(.semibold))
                .foregroundColor(Color(red: 0.06, green: 0.46, blue: 0.43))
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(controller.data.sampleBoards, id: \.id) { board in
                        let active = controller.viewedSample?.id == board.id
                        Button(board.name + (active ? " ✓" : "")) {
                            controller.selectSampleBoard(board.id)
                        }
                        .font(.caption2.weight(.semibold))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(Capsule().fill(active ? Color(red: 0.05, green: 0.58, blue: 0.53) : Color(red: 0.94, green: 0.99, blue: 0.98)))
                        .foregroundColor(active ? .white : Color(red: 0.06, green: 0.37, blue: 0.35))
                        .overlay(Capsule().stroke(Color(red: 0.6, green: 0.84, blue: 0.81), lineWidth: 1))
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func sampleBoard(_ sample: SampleBoard) -> some View {
        Text("\(sample.name) board — \(sample.address) · \(sample.boardId)")
            .font(.caption.weight(.semibold))
        VStack(alignment: .leading, spacing: 4) {
            Text("How to add a simple post to this board")
                .font(.caption.weight(.semibold))
                .foregroundColor(Color(red: 0.06, green: 0.37, blue: 0.35))
            Text(controller.sampleGuide)
                .font(.caption2)
                .foregroundColor(Color(red: 0.07, green: 0.31, blue: 0.29))
        }
        .padding(8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 12).fill(Color(red: 0.94, green: 0.99, blue: 0.98)))
        HStack(spacing: 6) {
            Button("Back to my board") {
                controller.closeSampleBoard()
            }
            .font(.caption2.weight(.semibold))
            Button("Show on map") {
                controller.moveCamera(lng: sample.center.lng, lat: sample.center.lat, zoom: controller.contract.view.locationZoom)
            }
            .font(.caption2.weight(.semibold))
        }
        ForEach(controller.viewedPosts, id: \.id) { post in
            postRow(post)
        }
    }

    @ViewBuilder
    private var ownBoard: some View {
        if !controller.boardId.isEmpty {
            Text("Your location board: \(controller.boardId)")
                .font(.caption.weight(.semibold))
            Text("\(controller.posts.count) posts · one board per map cell (\(controller.contract.board.cellDegrees)°).")
                .font(.caption2)
        }
        Text(controller.boardRule)
            .font(.caption2)
        // Easy way to leave a message: one box and a Send button.
        if controller.canPost {
            HStack(spacing: 6) {
                TextField("Leave a message on this board…", text: $controller.quickText)
                    .textFieldStyle(.roundedBorder)
                    .font(.caption)
                    .onChange(of: controller.quickText) { value in
                        if value.count > controller.contract.board.maxTextLength {
                            controller.quickText = String(value.prefix(controller.contract.board.maxTextLength))
                        }
                    }
                Button("Send") {
                    controller.quickPost()
                }
                .font(.caption.weight(.semibold))
                .disabled(controller.posting || controller.quickText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        } else if !controller.boardId.isEmpty {
            Text("Move inside the cell to leave a message here.")
                .font(.caption2)
        }
        if !controller.status.isEmpty {
            Text(controller.status)
                .font(.caption2)
        }

        ForEach(controller.posts, id: \.id) { post in
            postRow(post)
        }

        Button(showMore ? "Hide more options" : "More options: photo, video, or sealed post") {
            showMore.toggle()
        }
        .font(.caption2.weight(.semibold))

        if showMore {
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
        }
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
