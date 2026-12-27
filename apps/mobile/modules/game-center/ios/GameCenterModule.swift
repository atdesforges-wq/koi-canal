import ExpoModulesCore
import GameKit

public class GameCenterModule: Module {
  public func definition() -> ModuleDefinition {
    Name("GameCenter")

    Events("onChange")

    // GameKit calls the handler again whenever the player signs in or out.
    AsyncFunction("start") { [weak self] in
      GKLocalPlayer.local.authenticateHandler = { signIn, _ in
        let player = GKLocalPlayer.local
        self?.sendEvent("onChange", [
          "player": player.isAuthenticated ? player.gamePlayerID : nil,
          "asking": signIn != nil,
        ])
        if let signIn {
          self?.appContext?.utilities?.currentViewController()?.present(signIn, animated: true)
        }
      }
    }.runOnQueue(.main)

    AsyncFunction("submit") { (score: Int, leaderboard: String) in
      try await GKLeaderboard.submitScore(score, context: 0, player: GKLocalPlayer.local, leaderboardIDs: [leaderboard])
    }

    AsyncFunction("show") {
      GKAccessPoint.shared.trigger(state: .leaderboards) {}
    }.runOnQueue(.main)
  }
}
