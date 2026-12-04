# Pose Studio Development Handoff

Updated 24 November 2026. Form / Pose Studio is a local Three.js and Vite app for staging composition references. Open the [offline studio](offline/offline.html) to review the current build. The [README](README.md) covers setup and the full control reference.

## In-app AI scene tools

The browser calls OpenRouter or loopback Ollama through their chat completions APIs. Scene operations are registered in [scene-tools.js](src/scene-tools.js), with input validation before recording undo history. The adapter in [main.js](src/main.js) connects them to the existing asset library, posing and shot-camera controls. Pose IDs come from the same catalogue as the preset picker.

The same tool registry exposes timeline inspection, seeking, motion insertion, key capture, retiming, deletion, and work area editing. The animation catalog comes from the timeline preset picker. Chat and timeline controls share the editing functions in [timeline.js](src/timeline.js), which own the undo checkpoints. Key times use integer frames and the work area excludes its out frame.

The `create_animation` chat tool accepts 2–64 poses with increasing frame offsets from the playhead, starting at zero. Each pose inherits the preceding one and can change the mannequin’s world position and heading, local joint rotations, or hand and ankle IK targets. The tool validates the sequence and restores the staging pose before committing the editable keys through the same insertion path as a preset. The entire gesture uses one undo checkpoint.

[chat-provider.js](src/chat-provider.js) handles model discovery and bounded tool-call rounds. [studio-chat.js](src/studio-chat.js) owns the connection controls, cancellation, text replies and per-tool activity log. Chat history stays in the open tab. Explicitly saving the OpenRouter key writes it to the studio's local browser storage, independently of project files. The [README](README.md#in-app-ai-chat) covers provider setup and browser origins.

The read-only `inspect_viewport` tool captures the WebGL scene. Its JPEG goes into the next multimodal request, after all tool results. Chat history retains text. The recent four exchanges go into each request, and `recall_chat` can page through or search earlier exchanges in the session.

## Movement and camera

Surface spill clips store a copy of the marked triangle, barycentric weights, instance (when applicable), authoring scale and maximum surface radius. The [surface spill renderer](src/surface-spill.js) walks across shared triangle edges, welds UV seams, and approximates distances over the connected surface. The wet overlay uses the target's transforms and skinning. Renaming or deleting the original marker preserves the authored spill.

Liquid effects are stored in the project-level `liquidEffects` array. [Liquid sampling and rendering](src/liquid.js) use the asset track or joint transform at each droplet's emission time, deterministic cone sampling, gravity, a horizontal receiving plane and volume-based spreading. The [effect editor](src/liquid-editor.js) and chat share create, update and remove operations. The timeline bar spans the on/off emission schedule, while preview and exports evaluate airborne and landed liquid at the displayed frame. Existing projects load with an empty effect list.

The top menu holds File, Edit, Asset, and Location. Location includes the room selector, its lighting controls when applicable, and a shortcut to place a waypoint. Location reference markers use the same saved triangle anchor as asset markers, with `markerType: "location"`. Earlier named markers default to the asset category. Chat can use a waypoint name as `locationMarker` on an animation pose or a placement command.

Horizontal travel in `create_animation` defaults to a procedural walk for both providers. [Walk generation](src/walk.js) accepts stride length scale, leading foot and arm swing. [Two-foot jumps](src/jump.js) use the start and end ground positions, jump height in meters and clip duration. Use `movement: "authored"` for other actions. Both custom clips and library motions accept optional [performance beats](src/performance.js). Each joint’s local rotation offsets ease independently over the base motion. The baker preserves underlying ankle targets during a pelvis gesture and reapplies explicit contact targets at authored contact frames. The model interprets free-form direction through the shared chat instructions. Playback uses the ordinary saved keyframes.

Named AI reference markers share the triangle anchors and persistence of surface marks. They additionally store a unique name and clicked side. The chat tools expose live world position and a signed millimeter offset. The marker-aware limb solver in [contact-target.js](src/contact-target.js) can target the palm landmark or front shoe vertex and returns the remaining positional error after rig constraints.

[Motion presets](src/motion-presets.js) generate mannequin-only animation keys at the playhead. Stomps use a planted ankle target, a separate swing-foot path, an accelerating descent and delayed pelvis and arm recovery. The baker works in figure-local space using each rig’s own proportions. [Track insertion](src/animation.js) splits shared keys when the selected actor needs more room. Scene files and MP4 exports use the existing timeline format.

The timeline starts with a 10-second work area. Its two handles and draggable span select the frames previewed or exported. Timeline zoom and horizontal scrolling share one time scale across the ruler and key tracks. Saved animations store `workArea` as an inclusive in frame and exclusive out frame. Older files use their full stored duration. [Timeline UI](src/timeline.js) · [Scene migration and MP4 encoding](src/animation.js) · [Timeline tests](tests/animation.mjs)

| Control | Current behavior |
| --- | --- |
| **Move** | Dragging keeps the asset at its starting height, including an asset already above the floor. **Allow vertical asset movement** switches to a camera-facing drag plane. The same checkbox governs whole-figure pelvis drags in **Pose**. It is an editor setting shared across asset selections and starts off when the app opens. |
| **Model view** | Orbit above or below the model. Drag upward on empty space to look up from underneath. Orbit and pan stop on pointer release. |
| **Camera view** | The shot camera has its own full vertical orbit. Drag upward to go beneath the target and look straight up. Scene saves retain the two camera framings. |

The viewport input handlers choose the drag plane and configure the two orbit controllers. Timeline snapshots store camera framing. [Viewport and movement](src/main.js) · [Timeline](src/timeline.js) · [Camera state](src/animation.js)

## Hip, knee and shoulder alignment

The knee acts as a hinge, with up to 3° of sideways bend or twist. The foot can turn up to 20° to either side in the knee’s local frame and roll up to 12°. The ankle limiter uses each model’s resting ankle-to-toe direction, so it accounts for the slope of the female mannequin’s shoes. It also caps downward pitch at 78° in the shin’s frame to keep forward reach. Turn the thigh at the hip to redirect the knee and foot together. [Joint limits and figure updates](src/rig.js) · [Limb solver](src/limb-ik.js)

Hip swing and axial twist use the pelvis frame, so turning the character also turns the permitted knee directions. Hand IK uses an outward elbow pole relative to the chest. Dragging an elbow swivels it around the wrist target, including a pinned wrist. A torso-midline limit applies to each elbow.

The same limits run during editing, preset application, scene restoration and timeline playback. An older scene with excessive twist can therefore open with a corrected foot. Grounded reference presets apply the limits before measuring floor contact. [Preset grounding](src/reference-poses.js) · [Regression tests](tests/rig.mjs)

## Female mannequin proportions, chin and shoes

At 100% scale the standing female mannequin measures 182 cm in heels. The scan gains 3 cm between ankle and knee, 4 cm between knee and hip, 2.5 cm through the torso and 0.5 cm through the neck. The mesh and rest joints share the same height mapping. The procedural fallback uses its own heel-to-crown measurement to fit the same target. [Proportion mapping](src/default-female.js) · [Rig setup](src/rig.js)

The separate **Female mannequin (platform stilettos)** asset uses the same body proportions and pose controls. Both pumps have a 5.08 cm forefoot platform and an equally extended heel, bringing standing height to 187.08 cm. Scenes identify this variant as `femalePlatform`.

The female scan blends head and neck weights using height and forward depth at the jaw. The front chin follows the head through turns, while the throat blends into the neck. The rig test checks the visible mesh and the picking mesh with head-only, neck-only and combined rotations. [Skin weights](src/default-female.js) · [Rig tests](tests/rig.mjs)

Both shoes on the default female scan now curve inward from the rear counter into the 7 mm stiletto. The app reshapes the existing vertices before skinning and builds the picking mesh from that result. The rig test checks the rear profile of each shoe at four heights and the shaft diameter on both feet. [Shoe geometry](src/default-female.js) · [Rig tests](tests/rig.mjs)

## Selected object

The left panel follows **Selected object**. Mannequins and rigged fish open in **Pose**. Props and the room chair open in **Move**. Switch to **Rotate** for rotation rings or **Mark** for surface marks. Open **Move → Size** for dimensions and **Object options** for visibility or removal. **Mark** also works on location surfaces in an empty scene. [Selection and viewport controls](src/main.js)

## Surface marks

| Mark | Behavior and defaults | Scene data |
| --- | --- | --- |
| **Place mark** | Click a surface to place a world-space radial decal with an opaque center. RGB color, radius (10–100 mm, default 30 mm), and edge fade (0–100%, default 70%) are editable. The anchor follows the selected triangle as the mesh moves or deforms. | `surfaceMarks` stores the target, mesh, face, barycentric weights, appearance and optional instance index. Reopen the original imported GLB to restore its marks. |
| **Show character entry marks** | Enable it on the receiving mannequin. The contact patch updates while either character moves and disappears when they separate. Color defaults to orange (`#ff5934`). The halo extends 0–100 mm beyond the contact edge, default 12 mm. A 5 mm diameter circular contact therefore has a 14.5 mm outer radius. Foreground assets and the entering limb cover the mark by default. **Show marks through other assets** reveals the covered patch and halo. | `entryMarkTargets` stores the enabled receiving IDs. `entryMarkStyles` stores color, radius and `showThrough` per receiver. Older saves use defaults for missing settings. |

Manual decals sample the deformed triangle in world space. Live entry marks use a stencil pass against the other mannequin’s posed meshes and a jump-flood pass to locate the outline. The halo shader uses receiver depth to measure the spread in metres. Style changes reuse the cached contact field. [Manual decals](src/surface-marks.js) · [Contact detection and occlusion](src/entry-marks.js) · [Halo shaders](src/entry-halo.js)

## Pose preset gallery

**Browse pose presets** opens a thumbnail gallery for the selected mannequin. Only **Apply pose** commits an edit to the scene and timeline. The four WebP sheets are bundled in the offline app. Each has five columns in row-major order, with Stand, Walk, Sit, Run and High kick in the first row and reference studies in source order after that. The male sheets reserve the High kick slot. Regenerate the sheets when the pose definitions or models change. [Picker](src/pose-picker.js) · [Preview images](assets/pose-previews) · [Reference poses](src/reference-poses.js)

**female model poses** contains sixteen standing poses. The first four follow the original reference sheet from left to right. The remaining poses follow each batch of individual photos in attachment order. Entries 9–16 include the low clasp behind the back, crossed-toe and waist-hold poses, close heels, a crossed stride, and two downward glances with different stances. Arm targets are relative to the pelvis so hand placement adapts to mannequin proportions. The preview sheet stores one column per pose and one row per mannequin. [Pose definitions](src/female-model-poses.js) · [Preview sheet](assets/pose-previews/female-model-poses.webp)

**stomping poses** contains six static raised-foot poses in attachment order. Each uses the right foot for support. The thumbnail sheet has six pose columns and one row per mannequin. [Pose definitions](src/stomping-poses.js) · [Preview sheet](assets/pose-previews/stomping-poses.webp)

## Locations

### Streamer’s bedroom chair

The original chair is selectable as **Room chair** in **Model view**. Drag it along the floor or use **Rotate**. Its placement survives location switches, undo and redo, and scene save and load. It stays fixed during timeline playback.

The room loader groups ten named GLB nodes into a single prop while preserving their authored world transforms. The scene file stores the prop under the optional top-level `roomChair` field. Older saves without that field use the chair’s original placement. [Room loader](src/streamers-room.js) · [Scene controls and persistence](src/main.js)

### Prison basement

Choose **Location → Prison basement** for a low-poly medieval lockup with a stone vault, two barred cells, an ajar gate, a recessed stair, and an open floor for posing. The location uses its own lanterns, overhead light, and fog. Switching locations restores the lighting for the selected room and preserves camera framing.

The mesh is procedural and batched by material and shadow behavior. The scene file stores the location as `prison`. [Basement model and lights](src/prison-basement.js) · [Location switching](src/main.js)

## Asset library

**Geometry** adds Sphere, Cube, Cone, Cylinder, Hex, Pyramid, Wall, Ovoid, and Spherocylinder. Hex is a hexagonal prism, Pyramid has a square base, and Spherocylinder is a capsule. Each instance starts on the floor and uses the existing transform, visibility, undo, save, and timeline controls. [Geometry catalog](src/geometry-assets.js) · [Shared prop behavior](src/furniture.js)

**Animals** adds ten procedural low-poly models. These are their default dimensions at 100% scale.

| Animal | Sizes and posture |
| --- | --- |
| Crawdad | 10 cm and 17 cm long, both with claws lowered |
| Crab | Medium at 14 cm across and large at 24 cm across, both with claws lowered |
| Fish | 20 cm koi, 30 cm carp, and 50 cm catfish |
| Turtle | 12 cm, 20 cm, and 30 cm long, all with heads, limbs, and tails fully tucked inside closed shells |

Use **Pose** to drag a fish’s **Body** and **Tail** joints. A fixed anchor keeps the head stable while the two editable joints deform the mesh. **Reset pose** straightens the fish in place. Scene saves and timeline keys use the same two joint names, `body` and `tail`. The three turtle IDs stayed the same, so existing scene files use the tucked models when loaded. [Animal catalog and meshes](src/animal-models.js) · [Fish rig](src/animals.js) · [Scene validation](src/scene-state.js) · [Timeline](src/timeline.js)

## Running the project

From the project folder in PowerShell, run `npm.cmd install` if dependencies are missing. Use `npm.cmd run dev` for the local Vite server. To regenerate the offline app, run `npm.cmd run build:offline` and open `offline/offline.html`. Vite clears `dist` during a build. The four review PNGs are preserved in `review-images/`. [Setup](README.md#setup-powershell) · [Offline packager](scripts/offline.mjs)

## Verification and review

**Automated suite.** `npm.cmd test` passed on 23 November 2026. It covers knee bend and foot heading on all four scans and both procedural rigs, high kicks, seated floor contact, rig deformation, camera and asset interpolation, and imported furniture transforms. Two external legacy fixtures were absent and skipped (`../comfy/forehead-stomp-2.json` and `../comfy/run5/pose-v2.json`). [Rig tests](tests/rig.mjs) · [Animation tests](tests/animation.mjs)

**Earlier verification.** The production build and offline packager passed after the leg-limit change, with a Vite bundle-size warning. Separate headless Chrome checks exercised entry-mark color, radius, occlusion, undo/redo and scene restoration, upward shot framing, immediate orbit/pan release, and height-locked versus vertical drags. Earlier asset checks exercised the room chair, location switching, geometry creation, animal dimensions, fish joints and closed turtle shells.

**Desktop review sequence**

1. Add the low-poly male. Enable entry marks on him, then pose the female mannequin’s hand into and out of his surface. Toggle see-through while a foreground prop covers the contact. Save and reopen to check the receiver’s settings.
2. Drag an elevated prop with vertical movement off, then on. In Model view, release an orbit and a pan. Switch to Camera view and frame a shot from directly below.
3. Apply a raised-knee preset, orbit around the leg and inspect the toe heading relative to the knee. Compare the preview with the applied pose. Capture an image to inspect the framing and visible marks at export resolution.
