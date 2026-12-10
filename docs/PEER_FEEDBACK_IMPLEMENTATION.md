# Peer Feedback and Implementation

CodeMafia was presented during the Web App Demo on December 3, 2026. Following the demonstration, Team 10 received 34 peer evaluations assessing the application's usability, functionality, design, usefulness, features, and overall impression.

The feedback provided valuable insights into the application's strengths and identified opportunities to improve onboarding, communication, gameplay, accessibility, and the overall user experience.

## Peer Evaluation Results

The application received an overall average rating of **4.86 out of 5**, with an overall median rating of **5 out of 5**.

| Evaluation Criterion | Average Score | Median Score | Valid Responses |
|---|---:|---:|---:|
| Ease of Use | 4.91/5 | 5/5 | 34 |
| Functionality | 4.94/5 | 5/5 | 34 |
| Design and Appearance | 4.85/5 | 5/5 | 34 |
| Usefulness | 4.74/5 | 5/5 | 34 |
| Features and Completeness | 4.88/5 | 5/5 | 33 |
| Overall Impression | 4.85/5 | 5/5 | 34 |
| **Overall Results** | **4.86/5** | **5/5** | **34 evaluations** |

The results were recalculated from the individual feedback records. One participant did not provide a Features and Completeness rating, resulting in 203 valid numerical ratings across the six evaluation criteria. The missing rating was excluded from the calculations.

## Positive Feedback

Evaluators responded positively to the concept, technical functionality, and overall application experience.

The most notable strengths identified through peer feedback included:

- Combining programming education with an entertaining social deduction game.
- Clean, visually appealing, and engaging user interface.
- Multiplayer collaboration and strategic gameplay.
- Interactive coding challenges that encourage problem-solving.
- Automatic bot integration when fewer than four human players are available.
- Convenient QR-code access to the application.
- Support for both desktop and mobile browser layouts.
- Handling player disconnections and connectivity issues.
- Integrated voice communication.
- An enjoyable gameplay experience that encourages users to practice programming.

The positive feedback reinforced the project's original objective of making programming more engaging through collaborative and interactive gameplay.

## Feedback and Implemented Improvements

Following the demonstration, the team reviewed the feedback and identified improvements that could be incorporated within the remaining development scope.

| Peer Feedback | Implemented Improvement | Status | Verification |
|---|---|---|---|
| Provide clearer explanations of gameplay, roles, rules, and voting. | Developed an interactive How to Play tutorial with five guided lessons and an offline practice mode against scripted bots. | Implemented | `onboarding.spec.ts` |
| Provide a tutorial or demonstration before starting a game. | Introduced guided onboarding and interactive practice so new players can understand gameplay before joining a live match. A separate tutorial video was not documented. | Addressed through interactive onboarding | `onboarding.spec.ts` |
| Improve voice communication reliability. | Added microphone selection, clearer connection feedback, automatic reconnection attempts, ICE restart, and a Reconnect Voice option. | Implemented; physical-device verification pending | `OnlineModes.test.tsx`, `online.spec.ts`, synthetic-audio browser testing |
| Add text communication as an alternative to voice. | Implemented room-wide text chat, unread-message indicators, moderation, and mobile communication controls. | Implemented | `test_chat_and_skips.py`, `test_room_communication.py`, `room-communication.spec.ts` |
| Enable text communication in public lobbies. | Expanded room communication functionality to support public and private multiplayer rooms. | Implemented | Room communication and public matchmaking tests |
| Allow players to skip lengthy discussion periods. | Added Skip Discussion, allowing the discussion phase to end when all eligible active human players agree. | Implemented | `test_chat_and_skips.py`, `feedback.spec.ts` |
| Allow players to skip voting rather than selecting another player. | Added Skip Vote as an abstention option while preserving strict majority requirements for elimination. | Implemented | `test_chat_and_skips.py`, `PeerFeedback.test.tsx`, `feedback.spec.ts` |
| Ensure bots work correctly when there are insufficient human players. | Retained and verified public matchmaking with automatic bot filling, allowing users to play without assembling a complete four-person group. | Existing feature verified | `test_public_bots.py`, `public-bots.spec.ts`, hosted multiplayer verification |
| Make challenges and puzzles feel connected to the escape-room storyline. | Added named round missions, round-specific objectives, and recovered-component indicators to provide a more cohesive gameplay experience. | Partially addressed | `OnlineModes.test.tsx`, `online.spec.ts`, `test_online_modes.py` |
| Provide shorter, more readable, and more challenging questions. | Improved code formatting and introduced practice exercises ranging from beginner to advanced difficulty. The additional Data Lab deck provides alternative challenges for private rooms. | Partially addressed | Challenge interface, onboarding, and challenge deck tests |
| Tailor coding challenges to different users and skill levels. | Introduced practice exercises with different difficulty levels and selectable challenge decks. Fully personalized or adaptive challenge selection remains outside the current implementation. | Partially addressed | Tutorial, practice mode, and challenge deck verification |
| Improve the interface and reduce excessive buttons. | Reorganized controls, grouped settings, improved visual hierarchy, and refined gameplay and communication layouts. | Implemented | `layout.spec.ts`, `room-layout.spec.ts` |
| Improve mobile usability. | Refined responsive layouts, touch targets, communication panels, safe-area spacing, and small-screen navigation. | Implemented; physical-device testing pending | Automated viewport testing from 320 to 2560 pixels and hosted browser verification |
| Provide more player visuals and avatar options. | Added six selectable player avatars with server-side validation and persistence. | Implemented | `test_online_modes.py`, `test_session_api.py`, `onboarding.spec.ts` |
| Remember player names between games. | Added browser-based persistence for the last player name, selected avatar, and tutorial preferences. | Implemented | Browser leave, rejoin, and refresh verification |
| Improve loading performance and connection stability. | Introduced lazy loading for the tutorial and controlled communication retries with exponential backoff. | Improvements implemented; production performance not independently benchmarked | `useChat.test.tsx`, production build analysis |
| Provide additional login and authentication options. | Reviewed the existing room-specific authentication tokens and player authorization model. Full user accounts and additional login methods were kept outside the course project scope. | Deferred | Existing authentication and room-isolation tests |
| Support more than four players and introduce additional roles. | Evaluated the required changes to gameplay rules, role distribution, database structure, voting thresholds, and interface layouts. Larger rooms and additional role types remain future enhancements. | Deferred | Outside the current four-player ruleset |

## Additional Usability Improvements

In addition to directly addressing peer feedback, several complementary improvements were introduced to make gameplay clearer and more user-friendly.

| Improvement | Implementation | Verification |
|---|---|---|
| Challenge-Solver Notifications | Added notifications displaying the successful solver's name, avatar, and completed objective. | `feedback.spec.ts` |
| Leave-Game Confirmation | Added a confirmation dialog with a Stay in Game option to prevent accidental exits. | `PeerFeedback.test.tsx`, `feedback.spec.ts` |
| Unique Role Abilities | Introduced Detective investigation, Hacker sabotage recovery, and Civilian time extension to increase strategic gameplay. | `test_role_abilities.py`, `role-abilities.spec.ts` |
| Communication Moderation | Expanded room communication with reporting and moderation controls. | `test_room_communication.py`, `room-communication.spec.ts` |
| Challenge Deck Selection | Integrated Classic and Data Lab challenge decks, allowing private-room hosts to select alternative challenge content. | `test_challenge_decks.py`, `challenge-decks.spec.ts`, hosted multiplayer verification |
| Gameplay Communication Layout | Improved the placement and responsiveness of gameplay, chat, voice, and role controls. | `layout.spec.ts`, `room-layout.spec.ts` |

These features complemented the peer-requested improvements and contributed to a more complete multiplayer experience.

## Implementation Approach

The feedback was reviewed and prioritized according to its potential impact on usability, gameplay experience, technical feasibility, and the remaining project timeline.

Jiya led the implementation and integration of the peer-feedback improvements using a human-directed, AI-assisted development workflow. Requirements were defined based on the feedback, changes were implemented with coding-agent assistance, and the resulting functionality was evaluated through gameplay testing, automated tests, browser checks, and continuous integration.

Gabriella's additional Data Lab challenge content was subsequently integrated to expand the available challenge formats and provide an alternative experience for private multiplayer rooms.

Throughout development, improvements were introduced while preserving the core gameplay rules, server-side authorization, role privacy, challenge security, and multiplayer synchronization.

## Verification of Peer-Feedback Improvements

The initial peer-feedback implementation was verified through backend tests, frontend tests, browser scenarios, dependency audits, and production build checks.

| Verification Area | Before Peer-Feedback Implementation | After Initial Peer-Feedback Implementation |
|---|---:|---:|
| Backend Tests — Pytest with PostgreSQL 16 | 443 passed | 450 passed |
| Frontend Tests — Vitest | 242 passed | 245 passed |
| Chromium Browser Scenarios | 8 passed | 9 passed |
| Additional Firefox Layout and Onboarding Scenarios | Not recorded | 3 passed |
| Additional WebKit Layout and Onboarding Scenarios | Not recorded | 3 passed |
| npm Dependency Audit | 0 known vulnerabilities | 0 known vulnerabilities |

These results represent the initial peer-feedback implementation stage rather than the final application release.

### Performance Improvements

The production entry bundle increased from 87.53 kB to 90.86 kB gzip following the addition of new functionality.

The interactive tutorial was configured to load separately through lazy loading, with a compressed bundle size of 2.40 kB. Idle chat does not generate additional requests beyond the existing game-state retrieval mechanism.

Communication retry behavior was improved using controlled delays of 2, 4, and 8 seconds.

These measurements were obtained from local builds and controlled testing environments. They do not establish production loading-speed improvements or account for Render cold starts and varying network conditions.

## Final Application Verification

Following further development, integration, and challenge deck expansion, the final application achieved the following verification results:

| Verification Metric | Final Result |
|---|---:|
| Backend Automated Tests | 515 passed |
| Frontend Automated Tests | 265 passed |
| Playwright Browser Tests | 17 passed |
| **Total Automated Tests** | **797 passed** |
| **Hosted Production Checks** | **122/122 passed** |
| Database Schema Version | 12 |
| Available Challenge Decks | 2 |
| Backend Continuous Integration | Passed |
| Frontend Continuous Integration | Passed |
| Integration Continuous Integration | Passed |

The final hosted verification included Classic private multiplayer gameplay, Data Lab private multiplayer gameplay, public matchmaking with automated bots, and responsive browser testing.

The automated test totals and hosted verification checks are separate results.

Detailed verification records are available in the [MVP Verification](MVP_VERIFICATION.md#current-release) and [QA Checklist](QA_CHECKLIST.md#hosted-checks).

## Deferred Improvements and Future Considerations

Although many peer suggestions were implemented, some improvements require additional development beyond the current course project scope.

Potential future enhancements include:

- Larger multiplayer rooms with more than four players.
- Additional character roles and expanded role combinations.
- Full user accounts and alternative authentication methods.
- Adaptive challenge difficulty based on individual player skill levels.
- A larger and more closely interconnected production challenge collection.
- Additional visual and video-based tutorial materials.
- Physical-device mobile usability testing.
- Physical microphone testing across separate networks.
- Production TURN relay verification.
- Additional performance benchmarking and infrastructure optimization.

These items remain future considerations and are not represented as completed functionality.

## Conclusion

Peer feedback played an important role in transforming CodeMafia from its initial MVP into a more complete and user-friendly multiplayer application.

The evaluation results demonstrated strong satisfaction with the application's functionality, ease of use, visual design, and educational gameplay concept. The feedback also highlighted opportunities to improve onboarding, communication, gameplay flexibility, challenge presentation, and mobile accessibility.

By incorporating these suggestions and implementing complementary features, the project expanded its functionality while maintaining the original objective of combining programming education with collaborative social deduction gameplay.

The feedback-driven development process demonstrated the importance of listening to users, prioritizing meaningful improvements, validating implemented changes, and maintaining transparency about remaining limitations.