# Form / Pose Studio

Recent changes, source locations, and verification are recorded in the [project handoff](HANDOFF.md).

A local Three.js / Vite figure-posing prototype. The female mannequin loads from the bundled Tripo GLB in glb_assets. The studio fits its existing skeleton to the scan and generates skin weights so the same pose controls work. The male mannequin uses male_1_mesh_textured_pbr_20261119175032.glb with a fitted skeleton and a uniform matte light-blue material. The offline build embeds both GLBs and their textures.

## In-app AI chat

Open **AI chat** in the upper-right corner of the viewport. Under **Connection**, choose a provider, then use **Load models** and select a Model ID, or enter the exact ID. Use a model that supports tool calling.

Choose **Attach images…** or paste a screenshot into the instruction box to add up to four references. Check the thumbnails, then send a direction such as “Match the pose in the first image and frame the shot like the second.” Choose a model with image input and tool support. The studio sends resized copies to the selected provider and includes them in the four most recent exchanges for follow-up directions. **Clear chat** clears the references from the studio chat.

For static blocking, the model can position a mannequin, turn it, and pose several joints or limbs in one undoable edit. During a long request, **Continue** resumes at the next pending action with the original instruction and tool results. **Stop** ends the request and leaves completed edits available to undo.

- **OpenRouter** requires an internet connection and your own API key. The browser sends your messages and requested scene data directly to OpenRouter. Entering a key uses it for the current tab. Choose **Save key in this browser** to reuse it when you reopen the studio from the same address and browser profile. **Forget saved key** removes the local copy. On shared devices, keep the key tab-only. [OpenRouter tool calling](https://openrouter.ai/docs/guides/features/tool-calling)
- **Ollama** uses the server on your computer, on port 11434 by default. Start Ollama with an installed tool-capable model. For browser access, run `npm.cmd run dev` in the project and open the printed `http://127.0.0.1` URL. This also works when a browser blocks Ollama requests from the standalone HTML file. Additional browser origins can be allowed through `OLLAMA_ORIGINS`. [Ollama browser origins](https://docs.ollama.com/faq#how-can-i-allow-additional-web-origins-to-access-ollama)

Try “Switch to the photo studio, add a chair one meter to the right of the selected mannequin, then frame them both from a low angle.” Follow up with “Move the chair half a meter farther away.” The model can inspect object and joint positions, place and turn assets, apply a library pose, and aim hands or feet. **Enter** sends and **Shift+Enter** inserts a line break.

For animation, try “At 2 seconds, insert High suspended stomp on the selected mannequin. Key the shot camera at the start of the stomp.” Chat can look up motion presets, read the playhead and tracks, set or retime individual keys, delete keys, and change the work area. Inserting a motion sets the work area to the clip and moves later keys on that mannequin if space is needed.

For an original gesture, try “Starting here, have the selected mannequin raise her right hand, wave twice, and lower it over two seconds.” Chat can submit the timed poses together. Each pose appears as an editable key on the mannequin’s track. One **Undo** removes the whole gesture and restores the previous timeline.

For a visual check, try “Look through the shot camera. Is the chair blocking her feet?” A model with image input and tool calling can request a fresh still of the active 3D view or the cropped shot. The activity log identifies each capture. The studio sends the image to the selected provider for that inspection.

For contact targets on props or characters, choose **Mark → AI reference marker (asset)**. Place **MarkA**, then choose **New reference marker** for **MarkB**. You can rename, reposition, or remove either point. Mark mode displays the labels and the selected point’s world XYZ coordinates.

For walking routes, choose **Location → Place location marker…** and click a floor or room surface. Repeat for **LocationB**. Ask chat “Walk from LocationA to LocationB, then pause.” These waypoints belong to the location where you placed them. You can edit them under **Mark → AI reference marker (location)**.

Describe the scene in your own words, for example “She returns to the counter for the third time and looks for someone to help.” Chat can choose a stride and layer a glance, shoulder turn or gesture over the footsteps. The same acting controls work during a reach, a seated reaction, a jump or a library motion. A two-foot jump includes a crouch, airborne arc and landing. The generated take is saved as editable timeline keys and plays back consistently.

Try “Walk near MarkA, pause, press it with her right palm, then kick toward MarkB twice. The first kick should touch it with the right toe. The second should reach 2 cm into the surface.” Chat can read the precise marked point and the normal toward the side you clicked. Positive depth goes into that surface. Markers follow their assets as they move and deform. Generated animation keys use marker positions at the playhead where the gesture was created.

The activity log shows which edits ran. **Undo** in the studio reverses one edit at a time. **Stop** cancels pending model work and keeps completed edits. Each request includes the last four exchanges. The model can search earlier directions and replies in the same tab when you refer back to them. Reloading the tab, clearing chat, or changing providers starts a fresh conversation.

## Liquid effects

Open **Effects → Liquid effects…**. Use a fixed world position, attach the source to a prop or joint, or choose a reference marker at the nozzle. The marker initializes the source position. Aim uses degrees relative to the attachment (+90° points up, −90° points down, and 0° yaw points along +Z).

Choose repeated pump, continuous spray, or short spill as editable starting settings. **Flow time per pulse**, **Pulses**, and **Time between starts** control when liquid comes out. Adjust droplet size, speed, spread, thickness and color independently. Enable **Collect into puddles** and set **Receiving surface Y** to the floor or tabletop height in world meters. Droplets land on this horizontal plane and spread there. Other meshes, sloped surfaces and container interiors do not participate in fluid collisions.

For liquid that stays on a curved object, place an **AI reference marker (asset)** on it. In **Effects → Liquid effects…**, choose **Surface spill**, select the marker, and set the spread radius, time, and color. The wet patch expands from the marked point over the connected mesh and remains attached when the object moves. A location marker also works for a room surface. Chat accepts directions such as “Spread blue liquid from MarkA over the sphere to a radius of 30 cm in two seconds.”

Preview or scrub to see the result. Drag the liquid bar to retime it or click it to edit. The bar covers the spread time for surface spills and the emission schedule for other effects. The wet area persists after the bar ends.

## Import a GLB

Choose **File → Import reference GLB…** to open a local, self-contained binary glTF model. The studio fits its longest dimension to 1.72 m, places it beside the mannequins, and centers the camera on it. Import again to replace the reference, or choose **File → Remove reference model**. The reference appears in PNG exports. Pose JSON stores the built-in figures only, so reopen the GLB in a new session. Imported skeletons retain their authored pose. The posing controls operate on the built-in figures.

Standard GLB geometry, embedded PNG/JPEG textures and Meshopt compression are supported. Draco geometry and KTX2 textures require decoders that are not bundled.

## Earlier procedural female mannequin revisions

The female figure now uses an ivory clear-coated material, a smooth waist/hip profile, a continuous featureless chest contour, a narrower tapered chin, and shaped thighs and calves. Simplified separated fingers and thumbs replace the oval hands; fingers move rigidly with the hand. The pumps now match the ivory body and have a curved high instep, pointed toe, slim contrasting sole, and separate 10.8 cm tapered heels. Procedural studio reflections make the gloss visible without external image textures. These are reference-inspired procedural changes, not a reconstruction of the pictured sculpt. Visual verification remains outstanding.

A later pass slimmed the female figure toward the glossy mannequin reference: narrower sloping shoulders, thinner arms, a longer, thinner neck, a smaller egg-shaped head, a narrower hip and waist, slimmer thighs and calves, a smoother groin blend, and a glossier, slightly darker ivory material so highlights are visible.

A further pass made the female mannequin glossy pink and gave it a sculpted mannequin head (brow, eye sockets, nose, lips, chin and small ears, all procedural displacement of a sphere). The pumps are now a bare foot lofted inside a separate deeper-pink open shoe with a low V-throat, a heel counter, a pointed toe and a thin square stiletto heel.

A GLB-referenced pass refit the female proportions to horizontal slices of a supplied image-to-3D mesh (scaled to the same 1.72 m height). That earlier procedural version used only measurements. The current default loads the bundled scan. The torso now has separate front and back profiles (bust, lumbar curve, buttocks, upper back), the legs and arms use measured elliptical radii (stronger calves, slimmer arms), the neck is thicker and sits behind the jaw, and the head uses the measured skull and jaw silhouette with softer facial relief. Foot length is about 13 % shorter, and normals are welded across the seam of each closed ring. A small `normalBias` on the sun light reduces shadow acne.

A follow-up pass used multi-angle screenshots of the same GLB: the body colour is now a deeper raspberry pink (shoes match), the face is a nearly featureless egg with only faint relief, the back of the skull tucks into the nape, shoulders are narrower with arms hanging closer to the body, the legs sit about 2.5 cm forward of the pelvis (so the buttocks project behind them, as in the reference), and the fingers are shorter, closer together and slightly curled.

The new `src/female-form.js` owns the female torso/head geometry, limb profiles, material and pumps. The existing rig, IK and saved-pose format remain in place. Earlier notes about the original female beveled sole and matte material are superseded by this revision. The fingers have no independent bones.

## Scope and verification

The default GLB was checked in a browser in standing and walking poses. The automated rig tests also exercise the supplied mesh, including skin weights, legacy poses and hand IK. The full manual acceptance checklist appears below.

The procedural bodies are simplified study forms, not production anatomical sculpts. Arms and legs have continuous weighted surfaces across elbows and knees. Torso, head and limb surfaces are merged into one skinned mesh but overlap at shoulders and hips rather than forming a watertight sculpt; extreme bends can show seams or volume loss. The rig does not enforce collisions, balance, finger articulation, or IK torso compensation. Presets are starting poses, not motion-capture poses. Highlighting tints the hovered figure and marks the selected joint; it is not a silhouette outline of the selected limb.

## Modeling choice

Procedural generation makes all geometry reproducible and locally bundled.
A shared skeleton and normalized blend weights deform continuous limb surfaces.
Pumps use a beveled sole/toe profile plus a separate 10.5 cm tapered heel.
This avoids external asset licenses and downloads, at the cost of sculpt quality.

## Setup (PowerShell)

Install Node.js 20.19+ or 22+ first. Open PowerShell in this extracted folder:

```powershell
npm.cmd install
npm.cmd test
npm.cmd run dev
```

Open the localhost address printed by Vite. This is a local static development server; it has no server-side application dependencies. Internet is needed only for the initial npm install.

```powershell
npm.cmd run build:offline
Start-Process .\offline\offline.html
```

For hosting on Vercel, select the Pose Studio folder as the project root, choose Vite, use `npm run build`, and publish `dist`. The hosted build serves its models as separate assets.

The optional offline build creates **offline/offline.html**, embedding the JavaScript and CSS into one file. Copy that file anywhere and double-click to use it without a server or internet. Use this file rather than dist/index.html for file:// access. WebGL must be enabled. Save/load uses explicit JSON downloads and file selection; there is no automatic save.

## File structure / implementation plan

| File | Responsibility |
|---|---|
| index.html | Vite entry point |
| src/main.js | Scene, lighting, UI, picking, drag planes, history, JSON and PNG |
| src/rig.js | Bone hierarchy, blended mesh generation, pumps, limits and IK |
| src/style.css | Responsive studio interface |
| scripts/offline.mjs | Inline compiled bundle for direct offline opening |
| tests/rig.mjs | Skin weight, deformation, reachable IK and serialization checks |
| package.json | Pinned package versions and commands |

Skeleton: pelvis → spine1 → spine2 → spine3 → neck → head. Each side branches from spine3 through clavicle → shoulder → elbow → wrist → hand, and from pelvis through hip → knee → ankle → toes. Dimensions are in metres, Y up, Z forward. At 100% scale, the male stands approximately 1.73 m tall and the female stands 1.82 m tall in heels. Build controls scale width/depth uniformly; they are not muscle morph targets.

Two-bone analytic IK uses the law of cosines to choose a bend point and aligns upper/lower bones to the target. Elbow and knee dragging moves a pole direction while retaining the endpoint target. Targets beyond reach are clamped, then local Euler limits are enforced. Limits can prevent exact target reach. The hand handle drives the wrist endpoint, so the simplified hand extends beyond it. Pins are reapplied during dragging, on a best-effort basis within reach. Pins are cleared by presets and mirroring.

## Scene assets

In **Selected object → Mark**, choose an RGB color, a radius from 10 to 100 mm (30 mm by default), and an edge fade. Click **Place mark**, then click a visible surface in either view. Higher fade values spread the transition toward the center. Select a placed mark to edit or remove it. Scene JSON stores the marks. For marks on an imported GLB, reopen the same GLB with the scene.

To check blocking, select the mannequin whose surface you want to inspect and enable **Mark → Show character entry marks**. The patch shows where its surface passes inside another mannequin. Foreground assets, including the entering limb, cover the patch by default. Enable **Show marks through other assets** to see the covered area and its halo. Pick an **Entry mark color** and adjust **Radius beyond contact edge** from 0 to 100 mm. The color fades over that distance on the receiving surface. The default adds 12 mm around the contact, giving a 5 mm diameter circular contact an outer radius of 14.5 mm. Set the radius to zero to see the contact alone. You can pose either character. The patch clears when they separate, and the scene saves each mannequin’s settings.

A new scene opens with a single female mannequin. Open **Asset → Add asset…**, select a mannequin under **Characters**, or a coffee table, chair or dance pole under **Furniture**, then choose **Add to scene**. Each click creates an independent instance. Select an asset using **Selected object** or click it in the viewport. Drag furniture along the floor or use the rotation rings. **Save scene** includes all library assets and their poses, placements, visibility and scale. Older pose files can still be loaded.

## Controls

Under **Pose**, open **Browse pose presets** to compare thumbnails of the selected mannequin. Select a card and choose **Apply pose** to use it. **Cancel** or **Escape** closes the gallery and keeps your current pose.

- Select the female mannequin and drag an ankle toward head height, or choose **High kick** as a starting pose. Drag the knee to adjust the bend direction. The scanned foot also bends at the toe handle.
- Choose **Selected object → Rotate** to show the three rings around the pelvis. Drag green to change facing direction, red to pitch, or blue to roll. The rotation moves pins with the figure and is included in undo, saved poses and PNG exports. The rings are hidden in exports.

- Under **Object options**, toggle **Show object** to change the selected asset’s visibility.
- Drag body surfaces or visible joint dots. Handles give the most precise selection.
- Hand/wrist and ankle: IK. Elbow/knee: bend pole. Head, chest, shoulder and other joints: rotate.
- Drag the pelvis to move the whole figure, or Shift-drag it to rotate the pelvis locally.
- In **Move**, drag any part of an asset to slide it at its current height. Enable **Allow vertical asset movement** to raise or lower it with a drag. The same setting applies when dragging a mannequin by the pelvis in **Pose**.
- Empty-space left drag: orbit. Right drag: pan. Wheel: zoom.
- Pin a selected hand or ankle before moving the pelvis. Targets stay in world space.
- Reset returns the selected mannequin to standing.
- Undo/redo includes completed drags, presets, mirror, visibility, scaling and imports (100 states).
- Save scene writes the current scene assets. Loading an older three-figure file restores those two poses. PNG exports the current view without handles.

## Joint limits

These are posing limits in degrees. Most joints use local XYZ angles. For ankles, the columns give pitch relative to the resting foot, toe heading relative to the knee, and roll around the foot. The rig checks the knees, ankles and toes during posing, preset application, scene loading and timeline playback.

| Joint | X | Y | Z |
|---|---:|---:|---:|
| Pelvis | −45…45 | −180…180 | −45…45 |
| Spine 1 | −25…30 | −20…20 | −20…20 |
| Spine 2 | −25…30 | −20…20 | −20…20 |
| Spine 3 | −20…25 | −25…25 | −20…20 |
| Neck | −35…40 | −45…45 | −30…30 |
| Head | −30…30 | −35…35 | −25…25 |
| Clavicle | −15…25 | −25…25 | −30…30 |
| Shoulder | −170…60 | −80…80 | −100…100 |
| Elbow | −150…0 | −5…5 | −5…5 |
| Wrist | −70…70 | −60…60 | −25…25 |
| Male knee | 0…150 | −3…3 | −3…3 |
| Male ankle | −35…20 | −20…20 | −12…12 |
| Female ankle | −45…55 | −20…20 | −12…12 |
| Female knee | 0…165 | −3…3 | −3…3 |
| Female toes | −55…65 | −8…8 | −8…8 |
| Male toes | −30…45 | −5…5 | −5…5 |

The ankle also limits the downward angle of the ankle-to-toe line to 78° in the shin’s local frame. This accounts for the resting slope of high heels. Turn the thigh at the hip to change the direction of the knee and foot together.

Hip twist is limited to 35° in either direction relative to the pelvis. Rearward and cross-body swing are tighter than forward and outward lifts. Female rigs allow up to 175° of swing for high kicks and male rigs allow up to 135°. To pose a hand on the waist, drag the wrist to the waist, then drag the elbow to adjust the flare. The elbow stays on its own side of the chest while the wrist can reach across the body. The scanned shoe bends at the ball of the foot. The procedural pump is rigid and follows the ankle. The hand is simplified with no fingers. No hand-specific limit is currently applied.

## Replacing the mannequin later

1. Export a licensed or self-created skinned GLB from Blender, in metres with applied transforms. Include textures in the GLB. Keep files inside public/models/.
2. Load it with Three.js GLTFLoader and replace procedural geometry/material creation in Figure. Keep a bone-name mapping for the names used by the UI and solver.
3. Adapt rest axes, segment offsets and limits to the imported bind pose. Do not bind the imported mesh to unrelated procedural bones without retargeting its inverse bind matrices and weights.
4. Keep visible handles, snapshots and presets mapped to the imported bones. Test asymmetric poses, bending, mirrored poses and saving/loading.
5. The offline packager embeds the default GLB alongside the compiled JavaScript and CSS. Update the packager if adding further assets.

## Manual acceptance checklist after installation

Check both figures and browser console; test each limb, head and pelvis; test unreachable targets, bend poles and pins; orbit around bent joints and inspect heels; exercise undo/redo and JSON round-trip; export PNG; build and open offline.html with internet disconnected. These checks remain outstanding for this delivery.

## Camera and scene animation

To animate a mannequin, select it, move the playhead to the desired start, then choose an **Animation preset** and click **Insert animation**. The menu contains three punching motions, three kicks and five one-foot heavy stomps. **Preview** plays the inserted motion, and **Record MP4** exports its work area. The generated diamonds are ordinary editable keys. If the motion overlaps later keys on that mannequin, insertion shifts them just enough to fit. One **Undo** restores the previous timeline and work area.

The docked **Timeline** has a time ruler and rows for the whole scene, the shot camera and each library asset. Use **Model view** to navigate and pose assets. Drag upward on empty space to orbit beneath the subject and look up. **Camera view** gives the shot camera the same full vertical orbit. Each view keeps its own framing. Preview and MP4 always use the shot camera.

New scenes start with a **10-second work area**. Drag either end of the green bar above the ruler to choose the interval for **Preview** and **Record MP4**. Drag the middle to move the interval. The toolbar shows its in and out times, and the track label shows its length. Focus a handle and use the arrow keys to trim one frame, or hold Shift to trim one second. The out point is the first frame after the selection.

Use **−** to reveal time beyond the current end, then drag the out point into it to extend the timeline. Use **+** for finer placement, scroll horizontally to reach other times, and choose **Fit** to see the full timeline. Trimming preserves keyframe times. The separate **Duration** field proportionally retimes the sequence and its work area. Scene files save the range. Older scenes open with their full saved duration selected.

Choose a row, click or drag the ruler to set the time, then choose **Set key**. Select **Scene** to capture all rows together. Click a diamond to revisit it or drag it horizontally to retime. **Shift-click** another diamond on the same row to highlight both endpoints and every key between them. Press **Delete** or **Backspace**, or click **Delete keys**, to remove the selection in one undoable edit. On the **Scene** row, deleting or moving a diamond affects every track keyed at that time.

Revisit a model key by clicking its diamond or scrubbing to its exact frame. Editing a joint updates the full pose on that key automatically. Previously posed limbs are preserved. Between keys, use **Set key** to capture a new pose.

In **Camera view**, new scenes start with a **3:4** frame and a **35 mm** lens. Choose a focal length from the **Lens** dropdown. The outlined rectangle shows the shot. **Capture JPG** saves the default portrait frame at 1440 × 1920 pixels, using the local capture time in the filename, for example `composition_20261124_160509.jpg`. Saved scenes retain their camera framing.

**Record MP4** renders the same frame at 30 fps, up to 1920 pixels on the long edge and 1080 on the short edge. It uses H.264 when available and otherwise tries VP9. Imported reference GLBs appear as static scenery. **Stop** cancels the take and restores the editing view.
