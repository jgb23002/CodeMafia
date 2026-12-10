# Game and Technical Decisions

The [specification](../SPECIFICATION.md) defines the game rules and technical requirements. This document explains the key decisions made during development, including changes and improvements to the original project proposal.

| Decision | Current Behavior and Reason |
|---|---|
| **Server Authority** | The server assigns roles, validates answers, counts votes, and determines winners. Clients regularly request a shared `/game` snapshot, ensuring that all players follow the same game timeline and that outdated client states cannot override server decisions. |
| **Challenge Window** | The challenge timer was reduced from the originally proposed 180 seconds to 120 seconds to align with the implemented challenge engine and maintain an engaging gameplay experience. |
| **Phase Advancement** | The server automatically advances game phases based on persisted deadlines. This replaces the originally proposed host-only advancement mechanism and keeps all players synchronized regardless of when their clients retrieve updates. |
| **Answer Matching** | Answer validation uses normalization of case, spacing, numeric values, and comma-separated lists instead of requiring exact textual matches. This improves usability while maintaining server-side validation. |
| **Simultaneous Win Conditions** | If both the eight-challenge completion threshold and Mafia elimination conditions are satisfied when the winner is evaluated, the system prioritizes the escape condition and declares a non-Mafia victory. During normal gameplay, escape conditions are evaluated during the Challenge phase, while elimination conditions are evaluated during the Voting phase. |
| **Sabotage Window** | The full sabotage window remains available to prevent players from identifying Mafia activity based on an early phase transition. This helps maintain role secrecy and gameplay fairness. |
| **Eliminated Player Roles** | The identities of eliminated players remain private until the match ends, preserving uncertainty and encouraging continued strategic discussion. |
| **Challenge Attempts** | By default, each player receives three attempts per challenge. An optional shared-tries setting proposed by Gabriella limits each player to one attempt to discourage excessive guessing and reduce unnecessary time penalties. This setting remains disabled by default. |
| **Challenge Decks** | The application supports two challenge decks: Classic and Data Lab. Private production challenges for the Classic deck are stored securely outside the Git repository. Since the Data Lab answer keys are publicly available in the repository, Data Lab is restricted to private rooms. Public matchmaking always uses the Classic deck. |
| **Optional Features** | Unique role abilities, room text chat, and voice communication were optional features in the original proposal. These were implemented to improve collaboration, strategic gameplay, and the overall multiplayer experience, with appropriate authorization and room-access controls. |
| **Retention and Hosting** | The application supports persistent game records and cloud-based deployment. Ingress rate limiting, authentication token expiration, and data retention policies remain operational decisions for future production improvements. See the [deployment checklist](DEPLOYMENT.md#public-release-checklist). |

## Team Agreement

The project was developed around a shared set of gameplay rules, technical requirements, and API contracts. Each team member contributed to implementing or testing different aspects of the shared specification.

Jiya defined the game specification, API contracts, and system architecture. Michael contributed winner evaluation and sabotage validation. Gabriella implemented challenge completion and penalty rules and contributed to answer-validation decisions. Priyanshi developed tests for voting majorities, ties, suspicion-only rounds, and early winning conditions.

Although formal written approval from every team member was not recorded, team members implemented and tested their respective components against the shared gameplay specification. This helped maintain consistency across the integrated application.

## Development Approach

Throughout development, technical and gameplay decisions were refined based on implementation requirements, integration challenges, testing results, and peer feedback. The team prioritized gameplay fairness, role privacy, multiplayer synchronization, usability, reliability, and maintainability.

Additional features were introduced beyond the original MVP while preserving the core gameplay objectives. These decisions helped transform the initial proposal into a more complete, interactive, and accessible multiplayer application.