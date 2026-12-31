# Decisions

The log of what was decided and why, newest phase first. The full brief is
[`REWRITE_PLAN.md`](REWRITE_PLAN.md) (copied from cooking-rs at kickoff; this repo's copy
is now the one to edit).

## Status

| Phase                     | State                                                                            |
| ------------------------- | -------------------------------------------------------------------------------- |
| 0. Bootstrap              | Done. Live at `lorenzocerrone.github.io/menu-lock/`                              |
| 1. Design direction       | Done: direction B, with the notebook plan (design rules below)                   |
| 2. Data and logic         | Done (done before phase 1: it needs no decisions and gives the design real data) |
| 3. Screens at parity      | Done (signed off by the user on the preview)                                     |
| 4. Motion and personality | Done                                                                             |
| 5. PWA and cutover        | Done: menu.lock is live and cooking-rs redirects to it (2026-11-14)              |

Also done: the `add-recipe` skill (plan §9), in `.claude/skills/add-recipe/`.

## The round of styling: cut paper (settled 2026-12-31)

The user found the app basic: too much text, a household page that isn't where people look for it,
and paper that lacks personality. A first attempt restyled everything without asking, on
`claude/affectionate-hamilton-jvc05o`. It is not approved as a design, and stays as it is, to pick code from.
Its drawings were "a good base", but felt disconnected from the app.

Settled on mocks of a recipe, cooking mode and the profile, phone size, light and dark. Three styles were
shown: kitchen print, notebook pen and cut paper. **The user picked cut paper.** Nothing is built yet.

### The rules

They add to the [design rules of phase 1](#design-rules), and win where the two disagree. Two voices, sienna
as the only accent of the interface, the receipt and the notebook plan stay.

**Drawings**

- **Every shape is a piece of coloured paper**: a slightly angular edge, as cut with scissors, no ink outline,
  a small hard shadow under it, a thin light edge. Things are built of layers.
- **The colours are muted towards the paper**, and more so in the dark. Drawings may use any colour;
  the interface may not.
- **Pale things** (egg, garlic, milk, paper) get a thin brown edge and a firmer shadow, or they fade into the card.
- **One script gives all drawings the style** from the simple shapes in `scripts/art/`, so that a new
  drawing is only its shapes. Its output is plain paths: no SVG filters, which are slow on a phone.
- **A dish is its plate on a paper cloth**, from above, and nothing else: **no ingredients in the corners**
  (the user: they "could just be removed"). The cloth has stripes, checks or dots in a muted colour, a
  scalloped lower edge, and is a little wider than its card.
- **A cooking step is its tool with what is in it, from above**, showing what is happening: butter melting in
  the pan, not a packet standing in it. It lies on the card, without a disc behind it.
- **Ingredients and items** have a drawing on every line. The amount of drawings and the space they take
  are right (the user).
- **Drawings don't move.** Loops were tried, as stop-motion and smooth, and neither worked for the user.
  Movement at single moments (a step opening, Done, a timer ending) may be mocked later, on its own.
- **They are decoration**: hidden from screen readers, and never the only way to tell something.

**Paper**

- **Personality comes from small things**: a few coloured flecks in the page, as in recycled paper; tape on
  the dish and on the current cooking step; hand-cut edges on the round initials.
- **Tilt**: pictures and cooking cards lie up to half a degree crooked. **Lists are straight**, to be read easily.
- **Corners are 10px**, and cards have a soft fall under their hard edge.

**Fewer words**

- **An icon replaces a word when most apps use it for the same thing**: back, close, more (⋯), heart, time,
  people, sound, stop. The main action of a card keeps its word, with an icon: "Done".
- **Every icon has a name for screen readers**, the word it replaced, and a tap target of 44px.
- **What is rarely done or removes something goes behind ⋯**: edit and delete a recipe, stop cooking.
- **The tabs are drawings without words**: a calendar, a recipe book, a basket with the number left to buy.
- **A recipe's page** shows its time, when it was last cooked and the initials of who likes it. Its cuisine and
  tags are no longer on it, but the filters keep them. The tools are drawn beside "Steps".

**Profile**

- **A round initial at the top right opens it**, on every page but cooking and the recipe form. It replaces the
  link and the page "Household": your name, your home and who is in it, the deleted recipes, starting over.
- **What a reset erases is said in the question that follows the tap**, not on the page. That question still says
  how much is lost, that there is no undo, and asks for the word to be typed.

Not mocked yet: the plan, the grocery list, the recipe form and the wide screen. The pull request of each
starts with a mock.

### The order of building (proposed)

One pull request at a time, each with screenshots, waiting for the user's OK before the next.

| #   | Pull request       | What it changes                                                                                    |
| --- | ------------------ | -------------------------------------------------------------------------------------------------- |
| 1   | The rules          | This section                                                                                       |
| 2   | Faster screenshots | `scripts/shots.ts` from the branch: in parallel, or only some screens                              |
| 3   | The drawings       | The style script, all dishes, ingredients and items; a sheet of them to look at, no screen changes |
| 4   | Tabs and profile   | Tabs without words, the initial at the top right, the profile page                                 |
| 5   | The recipe list    | Cards with cloth and tape, fewer words, the flecked page, shadows and corners                      |
| 6   | A recipe           | The picture, a drawing on each ingredient, ⋯                                                       |
| 7   | The grocery list   | A drawing on each line of the receipt (mock first)                                                 |
| 8   | Cooking mode       | The tools drawn from above, a picture per step, buttons with icons                                 |
| 9   | The plan           | A small picture of each dish, and in the sheets that pick one (mock first)                         |
| 10  | The rest           | The recipe form, sheets, empty pages, the wide screen; `CLAUDE.md` and old images tidied           |

Every drawing is kept offline by the app. Measured in number 3, compressed: 39 dishes are about 100 KB, the 171
ingredients and items with one drawing per aisle 32 KB. The first download goes from about 377 to 516 KB.

## Opening it to others (2026-12-30)

Discussed with the user; nothing is built. [`ROADMAP.md`](ROADMAP.md) has the steps (L, W, H, X).

- **First a trial, to get feedback**: the app on a person's own computer, where an agent and the page share one plan, and
  a public guest version that a copy of the plan can be sent to.
- **On the computer it is a normal program first**, for any agent or none. Installing it from Claude's desktop app is a
  wrapper around it, so that it isn't tied to one company's app.
- **No strangers' data on the user's servers.** That keeps the costs at nothing, and leaves few of the duties that
  come with holding personal data. It is why the live plan is on their computer, and why a phone gets a copy.
- **No live plan behind a secret link**: the user wasn't convinced.
- **Hosting your own waits for the feedback.** Public accounts are put off, not ruled out; what was settled
  about them is in the roadmap.
- **The user's own app stays private**, for their household and a short list of people they know.

## Roadmap step D, second part: several households (started 2026-12-30)

[`ROADMAP.md`](ROADMAP.md) has what the user decided.

**The server** (the first pull request):

- **The list names the households** (`households`: id, name, time zone), and a person's must be one of them.
  This replaces "only home": a typo still shuts out one person and opens nothing. "home" needs no entry,
  so the list from before is still right, and a mistake in its entry never shuts anyone out.
- **An older server reads the new list too**: it ignores `households` and refuses who isn't in "home".
- **Each household knows its own id** (`ctx.id.name`) and looks people up only among its own: names,
  who changed a recipe, whose connection may stay open.
- **The app says which household it shows** (`?household=`), and the login says which it is. When they
  differ the server does nothing and answers 412, also to a reset or a recipe's change: those would
  otherwise land in the household someone was just moved to, while the old one is on their screen.
- **An app that doesn't say is from before this, so what it has is of "home"**: there it goes on as
  before, with what waited. Any other household refuses its connection without an answer, which it takes
  for being offline, so it forgets nothing and sends its plan to nobody.
- **An address opened by hand to read** (`/api/history`) needs no `household`.
- **"Today" is the household's**, for AI apps and for the date of a recipe's change. The app itself goes by the phone.
- **A household's id is never used again**: its data stays in Cloudflare when its last person leaves.
- **Tested with several people signed in at once** (`tests/server/households.test.ts`): the test signs
  logins as Cloudflare Access does, so nothing in the server is different for it.

**The phone** (the second pull request):

- **Each household has storage keys of its own** (`menu-lock.in.<id>.…`): its state, its recipes and the forms
  being typed. "home" has the keys there always were, so nothing on a phone in use moves or changes. Keys
  apart, and not a mark in one state: what isn't read can't show or be sent by mistake.
- **`menu-lock.household` says which one is shown.** Without it, it is "home".
- **`/api/me` says which it should be.** The app asks on opening, when it is looked at again, and when a
  connection is refused. If it is another, the app notes it and loads the page again: that leaves nothing of
  the old one on the screen or in memory. It opens on the plan, as a recipe that was open may not be there.
- **Until the server has answered, the last household shows**, as everything does without a connection.
- **What waited stays with its household**, and is sent if that person comes back to it.
- **A new phone starts as "home" too**, for a moment. So the first phone's plan can only ever become the plan of
  the household it was made in.
- **A browser that can't keep anything** can't open another household than "home", and says so: loading the page
  again would go on for ever.

**What people see** (the third pull request):

- **The Household page starts with its name and who is in it**, names only, from what the server says on
  connecting. The phone keeps the name, so it shows offline too.
- **A new household is welcomed on its plan**, by name, until the first change. That is while the server's
  `rev` is 0, so a household that was reset isn't welcomed again.
- **After a move the phone says so until "OK"**, also after closing the app. Not on a phone that had nothing: every
  new phone starts as "home" for a moment, and would say it for no reason.

## Roadmap step F: likes and sorting (started 2026-12-30)

[`ROADMAP.md`](ROADMAP.md) has what the user decided.

**Hearts** (the first pull request):

- **A heart is an `Edit`** that says whose it is, so it works offline like the rest. The server drops one
  that isn't from who is signed in, instead of making it theirs: a phone may have had someone else's
  heart waiting when another person signed in.
- **On connecting, the server says whose phone it is and what everyone is called** (ids and names, never
  emails). The phone keeps both, so hearts have names offline too. Until it has heard, there is no heart to tap.
- **In a table of its own**, so `SHAPE` stays and an older server isn't stopped by them. Stored by the
  person's id; the hearts of someone who has left stay there and aren't shown.
- **A reset of everything takes the hearts too**; deleting the history doesn't.
- **Tapped on the recipe's page only.** In the lists the names show beside a small heart: a card is one
  link, and a heart to tap in it would be hit by mistake.

**Sorting and the history** (the second pull request):

- **The order is chosen in the filter sheet, like a filter**: it has a chip that removes it, is in the
  address, and works when picking a recipe for a day too. Without one the recipes are by title.
- **"Liked first" goes by how many people like a recipe**, so what everyone likes is on top.
- **"Not cooked lately" starts with what there is no record of**, then what was cooked longest ago. What is
  planned counts as cooked on its day, or it would suggest tomorrow's dinner. The cards say when each was last cooked.
- **The server sends the day each recipe was last cooked** with every message, a small list, and not the
  history itself. The last two weeks a phone knows from the plan. It keeps both, so this works offline.
- **`get_history` for Claude**: the past days with their meals and changes, and how often each was made; the
  last two weeks unless asked otherwise. It says where the records start, so that "never" isn't
  concluded from a short history. At most 100 meals are listed, all are counted.

## Roadmap step R: recipes in the app (started 2026-12-30)

[`ROADMAP.md`](ROADMAP.md) has what the user decided. It reverses "recipes are edited through an AI app,
not in the app" (2026-12-27): the hard part, versions and conflicts, was built since.

**Deleting, bringing back, going back** (the first pull request):

- **The app sends a change to `/api/recipe`**, not as an `Edit`: an edit waits on the phone and is sent
  later, and a recipe's change must be decided against the versions there are now. It goes through the
  same `planVersion` as Claude's, so both make the same versions.
- **Only from the app's own address** (`Origin`), as for the live connection: another site could otherwise
  send it with the visitor's login. The person comes from the login.
- **The answer only says whether it was saved.** The recipe itself arrives over the live connection, as on
  every other phone, so there is one way in.
- **Bringing back is a change of its own (`unhide`)**, not going back to the version before: that could
  take back what someone changed meanwhile.
- **The app says "deleted"** where Claude's tools say "hidden". Versions made before this still say "Hidden".
- **Deleting asks first, and has an Undo.** For the household's version of a shared recipe it offers the
  original instead, as Claude does.
- **Going back from the list of changes** isn't offered for a version that was deleted, or for the current one.
- **The deleted recipes are linked from the Household page** (since the third pull request; before, under
  the list of recipes).

**Deleting several** (the second pull request):

- **"Select" turns the cards into things to tick.** What is selected stays so while searching and
  filtering, so recipes can be gathered from several searches. "Select all" takes the ones shown.
- **No question first, but an Undo**: selecting is deliberate enough, and the button says how many.
- **All or none**: `/api/recipe` also takes a list, which the household plans first and saves in one
  step. So one Undo brings all of them back, and phones get one message.

**Starting over** (the third pull request):

- **`/api/erase` erases everything but the history, or only the history.** Same door as `/api/recipe`. It is
  not among the tools for AI apps, and a tool can't reach it.
- **A reset has an id**, kept in the table `erased` with who did it. Phones get it with the state, keep it,
  and send it with every change. The server ignores a change that names another one, and the phone drops
  what waits as soon as it hears of a new one. An id, not a time: a phone's clock can be wrong. Not a
  count either: a database put back to an earlier day would count the same numbers again.
- **An older app doesn't send it, and its changes count.** The server can't tell whether they were made
  before the reset; refusing them would stop a phone that still runs the older app from changing anything.
- **What was dropped is said in a notice that stays until "OK"**, also after closing the app: a toast is gone
  before a phone that has just come back is looked at.
- **The history is complete after a reset**: past meals that were only in the plan are recorded first, with
  the titles of recipes that go. Today's meals don't count as cooked yet, so those go with the plan.
- **Deleting the history also takes the past days out of the plan**, which would otherwise come back into it.
  What was bought today stays struck through on the list until midnight.
- **A plan that can't be read stops both**, as it stops everything else.
- **No undo in the app**, but Cloudflare can put the database back, up to 30 days ("Restoring the server's
  data", below). Phones then keep working: they take whatever id the server has.

**The form that edits a recipe** (the fourth pull request):

- **Everything typed is text in one form (`RecipeForm`)**, also what is typed in the sheets for an
  ingredient and a step: closing a sheet, or dragging it down by accident, loses nothing. What can't be
  read yet is said under the form, and it can't be saved until it can.
- **What wasn't touched comes back exactly as it was**, amounts that are shown rounded included. Otherwise
  the list of changes would name things nobody changed.
- **The form is kept on the phone while it is typed**, until it is saved or thrown away, and is there again
  when the recipe is edited next. It is never sent by itself.
- **Under the form: what saving would change**, in the words the list of changes will have.
- **When someone else saved first**, the person sees both changes and chooses: theirs instead, starting
  again from the new version, or going on. Nothing is merged. A form that wasn't touched follows the new
  version. Versions that end up with the same recipe (deleted and brought back) are no clash.
- **Replacing or removing an ingredient does so in the steps too**, but not in their text, and it says so.
- **Not for a version this app can't read**: a newer app wrote it, and saving would replace it unseen.

**New recipes and new ingredients** (the fifth pull request):

- **A new recipe is the same form, starting empty**, sent as `add`: the one Claude's `add_recipe` goes
  through. What isn't filled in yet is said, but not in red: it is no mistake.
- **No second recipe with a title that is there**, also a deleted one: nobody could tell them apart. The
  form says so while typing.
- **An ingredient that isn't in the list is made in the form** and saved with the recipe, for every recipe
  after it. The nearest ones are offered first: two for the same thing would split the grocery list.
- **How it is bought and its aisle have to be chosen**, none is chosen to begin with: once saved they
  can't be changed, as amounts in plans and recipes count on them. Until then they can.
- **"Made from meat or fish"** is asked where the aisle doesn't say so (gelatin): a recipe is vegetarian
  or not by its ingredients.
- **What a piece is called ("clove") isn't asked**: Claude can say it, the form keeps to what most need.
- **After saving, the new recipe opens.** Its id is made by the server, so the phone waits until it has
  arrived over the live connection.

## snake_case in the data files (2026-12-29)

`prepTime`, `cookTime` and `perPiece` are now `prep_time`, `cook_time` and `per_piece`, like the fields of
the steps (the user). In the code a resolved recipe keeps `prepTime`, like all of its fields.

- **What a household has made is still stored with the old names** (`asStored` in `src/lib/own.ts`): a phone
  with an older app would leave an ingredient with `per_piece`, and every recipe with it, out. Nothing
  stored had to change, and an older server can still be put back. Both names are read.
- **`change_recipe` and `add_recipe` take only the new names.** A chat that still has the old ones is told
  so, and nothing is saved.

## Cooking mode, 1: steps with details (2026-12-29)

`src/lib/schema.ts` has the fields and `src/lib/steps.ts` the rules.

- **A share, not an amount** ("half the butter" is 0.5): it stays right when the amount or the servings
  change. "All of it" may come more than once (broth is heated, then added), so only shares are added up.
- **`preparation` says what can overlap** (the user's word), instead of steps that point at each other:
  numbers would be wrong after an edit, and the name also helps whoever cooks. Its steps go in order; a
  step without one waits for everything before it. It can't wait for only some of them: not needed so far.
- **When to start a preparation is worked out**, not written: a written start is wrong as soon as a time
  changes or a timer gets more minutes.
- **`hold` says how long something can wait.** An agent asked to review the format as a cook (the user's
  idea) wrote out eight dishes and a dinner of three. The burners and the oven were never short; the
  cook's hands and the waiting were. So not everything should be done at once: fry the aubergine early,
  because it can wait and the pasta can't.
- **`note` on an ingredient in a step** ("yolks"), like the one in the list of ingredients.
- **Oven temperatures are with the fan, and heating is not a step** (fan: the user). A heating step
  without a preparation would hold up everything after it.
- **From the same review, for later**: frying in batches, a grill setting, how far an oven temperature can
  be off when two dishes share it, dishes served one after the other. Preparation and cooking time could
  be added up from the steps once all recipes have times.
- **Tools are a short fixed list**, so that two dishes can be seen to need the same one. The oven is not in
  it: a step has its temperature, because two dishes can share an oven only at the same one.
- **Only what can't be right fails the check** (the user): an ingredient that isn't in the recipe or is
  twice in a step, shares over the whole, a range that ends before it starts. The rest is advice in the
  `add-recipe` skill.
- **Phones read a household's steps leniently**: a detail that can't be read is left out, not the recipe.
- **`change_recipe` and `add_recipe` take them too** since the pull request after it, and check them like a
  recipe file. A step that uses a new ingredient gets its key with it.
- **The recipe page says what to have ready** above the steps (oven, pots, dishes), as heating the oven is
  no step.

### The other recipes

All 39 shared recipes have steps with details (the user, 2026-12-29: all of them at once).

- **Ingredients, servings and the total times are as they were.** Only the steps changed.
- **What the old steps took for granted is a step now**: chopping, boiling the water, heating the broth,
  making the coffee for the tiramisù.
- **Times the old steps didn't give, and how long things can wait, are estimates.** Correct them after
  cooking.
- **Long chilling is a preparation of its own** ("Chilling"), so that its last step can say how long the dish
  keeps, although a finishing touch comes after it.

### The cooking screen

`src/lib/cooking.ts` has the session, `src/routes/cook.tsx` the screen.

- **The session is part of what the household shares** and changes through the same edits, so it works
  offline and on every screen without anything new to send it. The server keeps it in a table of its own:
  one that can't be read counts as nothing being cooked, and never stops the plan.
- **A timer is stored as the moment it ends**, so all screens agree as far as their clocks do.
- **The servings are fixed when cooking starts, the meal's changes are not**: an ingredient swapped halfway
  shows at once.
- **A finished timer rings for ten minutes at most**, and only on the cooking screen. A browser allows sound
  only after a touch, so until then the button says "Tap for sound". The switch is each device's own.
- **Every step with a time offers a timer**, also a short one. Without a name of its own it is called
  by the first words of its step ("Warm the milk"), as "Step 6" said little (the user, 2026-12-29); not
  by the preparation's name, which would clash with its long timer.
- **The steps are shown as the tree they are** (the user, 2026-12-29, from a mock-up): with one step on the
  screen, finding out what could be started took many taps on Next and Back. **On a phone**, each step that
  can be done now is a card with all it needs, under a small tree of numbers. **From 1024 px** (a computer, a
  tablet on its side), the tree is a map beside one large step.
- **Done replaces Next and Back.** Each step is marked by itself, in any order the tree allows; what waits
  can be read but not started. Done takes the step's timer away. "Not done yet" also opens again what
  needed the step.
- **What is stored stays readable by an older app**: `step` is the first that isn't done, and `ahead` the
  later ones that are. An older app shows `step`, and its Next marks everything before as done. A step
  whose timer still runs counts as not done, as an older app moves on from it.
- **The server doesn't check what a step needs**, as phones that were offline may know better.
- **Which step is large is each screen's own**, no longer the household's. Without a choice it is the most
  urgent: a timer that is done, then what needs hands, then what only simmers.
- **"Stop cooking" is always in sight** (the user didn't find it in the list of steps). It and the last Done
  can be undone for a few seconds.

### Cooking with Claude

`src/lib/cookingTools.ts` turns what is asked for into the same edits as a tap.

- **`mark_step` answers with what can be done now**, amounts included, so "done" is one call and not two:
  that is what makes it quick enough to talk to. It took the place of `go_to_step` when the steps became a
  tree: "next" can mean two things then, and Claude asks if it can't tell which.
- **Every tool says what it becomes** ("step 5 is done", "7 minutes from now"). So Claude has to know where the
  cooking is: `get_cooking` says so, and someone may have tapped in between.
- **`set_timer` with nothing given starts the step's own timer**, and does nothing when that runs already.
- **Naming only the recipe means today's planned meal of it**, if there is one: its changes would
  otherwise be forgotten without a word.
- **Another dish is replaced only with `replace`**, which Claude may send once the person agrees.
- **Claude can't speak up when a timer ends**, and its tools say so: the screen in the kitchen rings.

## Roadmap step S: what F needs of it (2026-12-29)

[`ROADMAP.md`](ROADMAP.md) has what the user decided. `src/lib/readShared.ts` reads what the server has
stored; `worker/household.ts` keeps the rest.

- **The checks are those of the edits** (`src/lib/edits.ts`): everything stored came in through them. So
  none of them may ever get stricter. The simulation checks that all it stores can be read again.
- **What can be read stays exactly as stored**, with anything a newer app wrote beside it. A meal with a
  bad servings number or a bad change keeps its place without it.
- **The original is set aside by the change that replaces it** (table `set_aside`), in one step with it.
  Reading never writes, and the server's log is told once each time the household wakes. The log says
  how much was left out, not what: the original has that. Cloudflare's dashboard can show the table.
- **The server stops** when the state is newer (`shape`), is no plan at all, or had something on the plan
  of which nothing can be read. It then refuses connections (503) and closes the open ones without an
  answer. Every version of the app takes that for being offline and keeps its changes; "refused" would
  make it forget them, so this comes before looking at what a phone sent.
- **`/api/me` says so** (`stopped`), which is where the app's note comes from. Older apps say "offline".
- **`SHAPE` goes up only when an older server would misread the state**, because it stops the shared list
  there. A new table doesn't need it.
- **Records that can't be read** (meals cooked, purchases) are skipped and stay in their tables; only the
  log says so. One bad row used to break most of Claude's tools.
- **To repair a stopped household**: put the right version of the server back, or fix the check that is
  too strict. If the stored data itself is broken, it takes a hand: the dashboard, or a restore point,
  which only code can bring back.

## Cooking mode is step K (2026-12-29)

Off hold, after M and before F (the user, from a mock-up). Nothing is built. The app is on a tablet or a
computer and Claude on the phone; one step fills the screen; one dish at a time, with room for more later;
timers never start by themselves and change with a tap. [`ROADMAP.md`](ROADMAP.md), step K, has the rest,
and what is only proposed.

## Roadmap step M: one meal by Claude (2026-12-29)

[`ROADMAP.md`](ROADMAP.md) has what the user decided. `src/lib/mealChanges.ts` turns what Claude asks
for into the edits the app makes (`changeMeal`, `resetChange`). Nothing is stored in a new way.

- **One tool with a list of changes**, all or none: "no onion, and tofu instead of the chicken" is one
  request. When one can't be made, the answer lists what the meal has.
- **Ingredients go by name**, the meal's own as it is now. The recipe's name also works for one that was
  left out or swapped.
- **Amounts are stored for the recipe's own servings**, as the app does: a phone with an older app reads
  them so.
- **The same call twice changes nothing**, and nor does an amount that is the same in another unit.
- **Something that is in the meal already can't be swapped in or added**, as in the app: Claude is told
  to set how much there should be altogether.
- **A swapped ingredient "to taste" is stored with `toTaste`** (issue #52, 2026-12-30): without an amount it takes
  the recipe's. An app or server from before that leaves the word out and shows the recipe's amount, as it did.
- **What isn't added up on the grocery list is named in the answer**, so a mistyped unit is seen.
- **Asking first is only asked of Claude**, in the description, as with the other tools.

## Roadmap step G: groceries by Claude (2026-12-29)

[`ROADMAP.md`](ROADMAP.md) has what the user decided. Nothing is stored in a new way.

- **Items go by name, not by id**, for adding and removing alike: whatever is on the same line of the
  list is the same item. So a call made twice does nothing the second time.
- **Another quantity is the old item removed and a new one added**, in one batch: no edit changes an
  item that is for no day, and a new one would be unknown to phones with an older app.
- **1 l and 1000 ml are the same quantity**: then the item stays as it was typed.
- **`get_groceries` shows a line's whole amount, as the app does.** When what the days need of it was
  bought already, it adds how much is still to buy.
- **Asking first is only asked of Claude**, in the descriptions, as with the plan's tools.

## The order after step E (2026-12-29)

- **Groceries by Claude (G), then one planned meal by Claude (M), then F** (the user). Claude's tools
  were compared with what a person can do in the app: recipes are covered; the grocery list, one
  meal's ingredients and what was cooked are not. `get_history` is part of F.
- G and M store nothing in a new way. Their open questions are in [`ROADMAP.md`](ROADMAP.md) and are
  answered before building.

## Amounts set by hand say how many they are for (2026-12-29, issue #44)

- **A change with an amount has `servings`**: the recipe's own number when it was set. `applyChanges`
  converts it to what the recipe serves now, so it stays right when a commit changes that, and when a
  phone sends it late.
- **An amount without it** (from an older app) gets the recipe's number as it is at that moment, the first
  time the plan is changed after this update. One set before, in a plan nobody touches until a
  recipe's servings change, would still be read wrongly.
- **Changing a recipe through Claude still converts the amounts**: a phone with an older app doesn't
  know `servings` and reads them for the recipe's own.

## Roadmap step E: household recipes (started 2026-12-28)

[`ROADMAP.md`](ROADMAP.md) has what was agreed with the user, and the plan.

**No fixed recipes** (the first pull request; nothing new to see):

- **The recipes and ingredients are part of the store's state** (`data`), beside the plan. Screens
  read them from there, so they will redraw when the household changes one.
- **On the server they are passed in**: `handleMcp` takes them as a parameter, and the household
  has them as `this.data`. `DATA` is read only where the app and the server start.
- **The tools are made for the recipes there are**, at each request, because the tags and cuisines
  Claude can ask for come from them. That takes about a third of a millisecond.

**Storing and sending them** (the second pull request; nothing can make a recipe yet):

- **Two new tables**: `recipe_versions` (a row per version, never changed; no recipe in it means "the
  shared one") and `ingredients`. What was stored before is untouched.
- **`src/lib/own.ts` lays them over the shared ones**, the same way on the server, on a phone and
  for the tools. A shared ingredient always wins over one of the household's with the same key.
- **The phone says which recipes it has when it connects** (`/api/household?recipes=…`), and gets them,
  with the plan, only if they are others. It keeps them as they came, under `menu-lock.recipes`, so that
  an updated app can read what the one before couldn't.
- **A version of a shared recipe has that one's picture**; other recipes have the placeholder.
- **What can't be read is in the server's log**, by its id and the field that is wrong.
- **If the household still runs older code** just after a deploy, the tools go by the shared recipes.

**Changing them through Claude** (the third pull request):

- **`change_recipe` takes the whole recipe**, as `get_recipe` with `to_change` gives it, and the version it
  was made from. The server compares it with the one before and writes the line on what changed, so
  an ingredient that Claude dropped by mistake shows ("without Garlic").
- **The same call twice saves once**: when the recipe is already as sent, the answer is "already so", also
  if the version is old by then. Any other change from an old version is refused, with who
  changed what since and the recipe as it is now.
- **`restore_recipe` takes no version to start from**: nothing is lost by it, and it can be undone.
  Going back to 0 follows the shared recipe again, with later fixes to it.
- **The version and the converted amounts on planned meals are saved in one step**, and sent in one
  message.
- **The person's id is stored**, and the history given to Claude has the name from the list.
- **Asking first is only asked of Claude**, in the descriptions, as with the plan's tools.
- **`data/published.json` guards the shared recipes and ingredients**: a test fails when one is gone, or
  its unit, piece or piece size is different. `npm run published` adds new ones.
- **A tool that fails says to look and try again in a minute**: just after a deploy the household can
  still run the code from before it.

**New recipes, own ingredients, hiding** (the fourth pull request). The user tried the third in the
Claude app: it works, and adding a recipe from a photo was what they missed.

- **`add_recipe` takes the recipe and its new ingredients in one call**, saved in one step, so there is
  never a recipe without its ingredients. `change_recipe` takes new ingredients too.
- **The server makes the ids** (`cowboy_cookies-k3f9`), so an AI app can't choose one that is taken.
- **The same call twice saves once**: a recipe with that title and the same content is "already there".
  Another one with that title is refused, also when the first is hidden: two can't be told apart.
- **A new ingredient whose name is known is refused**, with the key to use: two entries for one thing
  would split the grocery list. The very same entry again is taken for the one that is there.
- **`find_ingredients` also gives what shares a word**: "white sugar" found nothing, though there is Sugar.
- **An ingredient can't be changed or removed once saved**, like the shared ones: recipes and bought
  amounts count on it. Claude is told so, and shows the new ones before saving.
- **Hiding is a version**, so `restore_recipe` with the one before brings the recipe back. `add_meals`
  refuses a hidden one, and `search_recipes` with `hidden` lists them.
- **`search_recipes` says which of the household's recipes can't be read**, so that the person hears of it.

**What the app shows** (the fifth pull request; the user chose from mock-ups, 2026-12-28):

- **A line on the recipe's card**, under the tags: "Your version", "changed by Ada · Mon 11 Jan". The user
  liked it as much as a list under the steps; on the card it is seen at once. A shared recipe nobody
  changed looks as it did, and so do the cards in the list.
- **A tap opens the changes**, newest first, down to the original. Only who, when and what: the old
  recipes themselves are not shown, Claude can do that. Going back is asked of Claude too.
- **Who changed it last comes with the recipe**, so it is there offline. **The list of changes is asked
  for when someone looks** (`/api/recipe-changes`), so that phones don't keep every old change.
- **`rev` has the names in it**: a new name in the list of people reaches the phones by itself.
- **A hidden recipe has no "Add to week"**: its page can still be opened from a planned meal.
- **"The original again"** after going back, and a note when the household's version can't be read.

## Roadmap step D, first part: who someone is (2026-12-28)

- **The list is one secret, `PEOPLE`**, read by `src/lib/people.ts`. JSON with a schema (the
  user), easier to extend and to check: `npm run people` does, by the server's own rules.
- **An id that is stored and a name that is shown** (the user's idea), so the name can change. The
  name is looked up in the list when it is shown, never stored.
- **A mistake shuts out only the person it is about** (the user), unless the JSON itself is
  broken. It is told by its place in the list, never by the email. Someone may have two emails.
- **Without the list a deploy fails** and the old version keeps running (`secrets.required` in
  `wrangler.jsonc`). Previews have no such check: there everyone is refused, and told why.
- **`/api/me` says who is signed in**, or why they get nothing. The app asks it where it used to
  ask for `sw.js`, so it answers "expired login" and "not on the list" at once.
- **Someone who isn't on the list** sees a notice above the app. An AI app can connect, and every
  tool gives the same explanation: a refused connection would only look broken.
- **A connection outlives a change of the list**: since October 2026 Cloudflare keeps them open
  while the Durable Object sleeps. So it checks the list each time it wakes, before it sends or
  takes anything. If it is awake when the list changes, that can take five minutes.
  Tried on the preview: the connection stayed open after the change, and was closed at the first
  message, which was not accepted. Browsers tell the app about ten seconds later.
- **Phones from before this have no person attached** and are closed once; they connect again and
  send what was not answered.
- **A removed person's phone keeps its last copy** (the user): wiping it would let a typo in the
  list delete unsent changes.
- **Nothing stored changes, and nobody is recorded yet**: step E's history starts with step E.
- **Locally** the person and the list are made up, given by `npm run dev:server`.

## Roadmap step P: planning by Claude (started 2026-12-28)

[`ROADMAP.md`](ROADMAP.md) has what was decided with the user.

**The tools that read** (the first step):

- **`get_week`, `search_recipes` and `get_recipe`** (`worker/mcp.ts`); `who_am_i` is gone. They
  answer in plain text with ids (`src/lib/assistant.ts`), not JSON: Claude reads it as well, and
  it is shorter.
- **What a tool takes is written once**, in Zod: it checks the call and is shown to Claude as JSON
  Schema, with the tags and cuisines there are. A wrong value is answered with the right ones.
- **An ingredient is found by any whole word of its names**: "chicken" is breast and thighs.
  Accents don't matter. The answer says which ingredient matched.
- **"Today" is the day in Zurich**, also for what counts as cooked.
- **`get_week` ends with the extras on no day** (issue #38), added up as on the grocery list, so
  that "what do I still have to buy?" gets everything. All of them are to buy: a bought one is gone.

**The tools that change the plan** (the second step):

- **`add_meals`, `update_meal` and `remove_meal`** become ordinary edits (`src/lib/planning.ts`) in
  an ordinary batch: `apply` in `worker/household.ts` is the one way in, for phones and tools.
- **Whether a meal is there already is decided in the same step as adding it**, so the same call
  made twice at once adds it once.
- **Each answer has the meal as it is now**, with its weekday and id, so Claude can say what it
  did and a wrong day is seen.
- **Suggesting first is only asked of Claude**, in the description of `add_meals`. The server
  can't tell who chose a meal.
- **So is asking before removing** more than one meal, or one with ingredient changes, in the
  description of `remove_meal` (issue #39): the server can't tell whether the user agreed. The
  answer says when changes went with a meal, because adding the recipe again doesn't bring them back.

## The order after step C (2026-12-28)

- **Planning through Claude comes next** (step P in the roadmap, issue #26): the user tried it,
  and the one tool there is could only say who was signed in.
- **Several households wait** until someone wants to join. Step E needs only the names.

## Before step E: no backup, and good recipes go into the repo (2026-12-28)

- **No backup outside the database.** The user weighed a private GitHub repo and Cloudflare's
  file storage (R2): for one household and perhaps a few friends trying it out, losing data is
  not the end of the world.
- **A household recipe that turns out well is committed here as a shared one**, which also
  keeps it safe.
- The answers to step E's open questions are in [`ROADMAP.md`](ROADMAP.md).

## Roadmap step C: one app (2026-12-28)

The user chose from mock-ups; [`ROADMAP.md`](ROADMAP.md) has all their answers.

**The plan first** (the first step):

- **The app opens on the plan**, at `/`, and it is the first tab. Recipes, with their search
  and filters in the address, are at `/recipes`. `/planner` is gone: nobody uses the app yet.
- **"Clear plan" is small and at the bottom**: the first thing on the first screen shouldn't
  be a button that deletes everything.

**What a meal still needs** (`src/lib/needs.ts`):

- **An ingredient is bought for a meal when the ticks cover everything planned up to and
  including its day**, so what was bought goes to the earliest meals. Two meals on one day
  count together. Worked out each time from the plan and the ticks, nothing new is stored.
- **`clearLine` can be told a day**: it then buys what the days up to that one need and
  leaves the extras on no day alone. The purchase records only what is new.

**The plan as tickets**:

- **A meal is a ticket**: the handle on the left, the name (it wraps, up to three lines), and
  a dashed stub with what is left to buy, or an "all bought" stamp. The name opens the meal,
  the stub its shopping. What has nothing to buy (leftovers) has no stub. The bullet and the
  ruled lines are gone: the handle and the stub took their place.
- **The date is the "+"**: tapping it opens the recipe picker for that day. "+ add an extra"
  is gone from the days; the picker leads to it.
- **The shopping sheet** (`MealShopping`) has the receipt's own lines (`ShoppingLine`, shared
  by both). It says "113 g on the list" when the list asks for another amount.
- **The caption** says "9 meals · 42 to buy", for the whole plan and all extras. The number on
  the Grocery tab is still this phone's range.

**Recipes say when they are planned**: the day is written on the card's tape ("Fri 1", "today
+1" when it is planned once more), and beside the recipe in the picker.

**The receipt opens into its meals**: "resolved from 9 meals" is a button, closed at first. Each
meal has its day and what it still needs, and opens the same sheet as on the plan
(`MealSheet`), over the list, so nobody loses their place in the shop. The names inside the
lines stay plain text: the line is the "bought" button.

## Roadmap step B: Claude can connect (2026-12-28)

- **It works**: the user added a preview as a connector in Claude, signed in with the emailed
  code, and Claude said who they are. So step E can edit recipes through an AI app.
- **Cloudflare Access is the OAuth server** ("Managed OAuth", in beta), on the same Access
  application as the app itself: one list of emails, and the same token for the server to
  check. Browsers still get the login page. Claude's sign-in covers the whole app.
- **`/api/mcp` speaks MCP by hand** (`worker/mcp.ts`), without a library or sessions, in the
  versions 2025-06-18 and 2025-11-25. A newer client is told no, and falls back.
- **The person is the email of the login**, not of the Claude account.
- **Only Claude's callback is allowed.** Another AI app needs its own added.
- Its one tool, `who_am_i`, stays until there are useful ones.

## Roadmap step A: meal history (2026-12-27)

- **Every planned recipe counts as cooked once its day has passed**, with its date, title,
  servings and changes. Extras on a day don't.
- **For two weeks it is only in the plan**, where a late change can still reach it. When the
  server drops the day, it writes the meals to a table of their own (`meals`), under the
  meal's id. A meal a phone sends more than two weeks late goes straight there.
- **`/api/history` shows both together**, behind the same login. Nothing in the app does
  yet, and nothing can be taken out (the user is fine with both).
- Days are dropped only when a phone sends a change, so nothing runs on a schedule.

## Roadmap step S: safety (started 2026-12-27, parked the same day)

**Late changes** (the first part):

- **The shared plan keeps a day for two weeks after it has passed**, on the server and in
  each phone's copy. Nobody sees it. Before, a dinner moved to Friday without signal and
  sent after midnight was lost: its day was dropped before the move was applied. A
  simulation of three phones found it, and stays as a test.
- **What was bought for that dinner is asked for again**: ticks count only for what is
  needed from today on, so that last week's shopping doesn't cover this week's meal.
- The version before this one drops the past days it is sent, so both can be in use.

## The roadmap rethought around the server (2026-12-27)

Before cooking mode, the user stopped to rethink the app: it felt like three things in
one, and it now has a server. [`ROADMAP.md`](ROADMAP.md) has the steps. What they decided:

- **It should feel like one app** before anything new is added. Cooking mode is on hold.
- **For a handful of people they know, not a product**: no open sign-up, and nothing that
  brings upkeep, cost or security worries. Sharing their Cloudflare account is fine.
- **Several households**, independent of each other, each with its people.
- **Recipes become dynamic**: shared ones for everyone, and a household's own recipes and
  versions, which no other household sees. This reverses "recipes are static files in the
  repo" and "no accounts" (plan §1 and §2) once those steps ship.
- **Recipes are edited through an AI app over MCP**, not in the app. Not Claude only.
- **Every edit is kept, with who made it**, so it can be rolled back.
- **Scoring is very simple for now.**
- **The roadmap isn't followed blindly**: each major step starts by checking the direction
  and the context again, and open questions are discussed with the user before any code.

## Roadmap phase 2b: Bought and Have it (started 2026-12-27)

**The Household aisle** (the first step):

- **41 things that are not food** are in the dictionary, in a last aisle before Other, so
  each has one name before purchases are recorded: "loo roll" and "toilet paper" are the
  same line. Counted in pieces, with the usual pack as the label ("2 packs").
- **They are offered as extras**, on the list or on a day, but not when changing a meal's
  ingredients.
- **An extra without an amount** shows none; it used to say "to taste".
- One typed earlier moves from Other to its new line by itself. If it was ticked, it
  comes back unticked, once.

**Bought / Have it** (the second step):

- **The line itself is the "Bought" button**, as the tick was; "have it" is small text
  under the quantity. A box beside each line was tried first; the user found it ugly and
  out of place (2026-12-27). Its tap area is still 64 by 44 px.
- **An extra on no day leaves the plan when it is cleared**; a toast with "Undo" (6
  seconds) puts it back under its old id. A line that was only ticked has no toast:
  tapping it again is the undo.
- **A line with an extra still to buy is never struck through**, whatever was bought for
  the recipes before: the extra was added because more is wanted.
- **A purchase records what is new**: the extras, and what the days need beyond what was
  ticked before. It says whether some of it was an extra, which suggestions (phase 4)
  need, and whether some was for a day of the plan.
- **Bringing a line back removes today's purchase of it**: that was a mistake. An earlier
  one stays: it was used up.
- **The server keeps every purchase** in a table of its own; phones are sent only
  today's. `/api/purchases` shows all of them, behind the same login.
- **Extras ticked in the previous version** leave the list when the server first reads its
  old data, without a purchase, as nobody knows when they were bought.

**Restoring the server's data** was tried on a throwaway Worker (2026-12-27): Cloudflare
can put a Durable Object back to an earlier moment, up to 30 days ago
(`getBookmarkForTime`, `onNextSessionRestoreBookmark`, then `ctx.abort()`). By time it is
approximate: it went back a little further than asked. The app has no button for it; it
takes a small temporary change to `worker/household.ts`.

## Roadmap phase 2a: the shared list (started 2026-12-27)

**Stable ids** (the first step; nothing visible changes):

- **Every meal and extra has an id**, 64 random bits from `src/state/newId.ts`. The plan's
  operations and the store's actions take that id, never a day and a position, so a change
  still finds its meal after someone else moved or removed others. One for a meal that is
  gone does nothing. `src/lib` stays pure: whoever adds something passes the id in.
- **Moving and reordering are one operation**, `moveMeal(plan, id, day, position)`.
- **Links carry no ids** and are the same bytes as before; the copy in localStorage has
  them. When the address holds the plan this device has stored (any reload), the stored
  copy is used, so ids survive. A plan read from a link gets new ones.
- **A planned meal's recipe page** is `#/recipe/<id>?meal=<meal id>` instead of a day and a
  position. On another device that id means nothing, so the page shows the recipe's own
  servings there; the plan in the link still opens.

**Edits as small changes** (the second step):

- **Everything the household shares changes through an `Edit`** (`src/lib/edits.ts`): a
  small JSON message that names a meal by id and says what it becomes. Sent twice in a row
  it does the same as once; about something that is gone it does nothing. The store's
  actions make them, and the server will apply the same ones.
- **A tick remembers how much was bought** (`src/lib/ticks.ts`), by unit, and each phone
  works out whether that covers the line it shows. So changing the day range never deletes
  a tick. It is dropped only when nothing from today on needs the ingredient.
- When the plan needs more, the whole line comes back, as before. New: if the need shrinks
  again, the line is ticked again, because the tick was kept.
- Two phones ticking the same line keep the larger amount. Unticking removes the whole
  tick, whatever range it was made in.
- Remembering what each meal was ticked for was tried and dropped: planning another meal
  with salt "to taste" brought back salt that was already ticked.
- Ticks stored by the previous version are not read: ticked lines come back once.

**Cloudflare only** (the user): the static version is frozen, not deleted, and plan links
go when the phones connect. Why and what it means: `ROADMAP.md`, "One version".

**The server** (the third step; the app doesn't use it yet):

- **One address, `/api/household`.** A WebSocket gives the whole state on connecting and
  after every change; a plain GET gives it once. A plan is a few KB, so sending all of it
  is simpler than sending differences and can't drift.
- **Phones send batches of edits**, each with its own id. The server remembers the ids for
  90 days and applies a batch once. Edits alone are safe to repeat only straight away:
  "add candles", sent again after the other phone removed them, would bring them back.
- **The server knows the recipes**, bundled with it (`vite.worker.config.ts`), so it can
  drop the ticks of what nothing needs. It does so before a batch too, so last week's
  onions don't count for a meal added today. It goes by the date on the phone, if that is
  within a day of its own.
- **A batch it can't read is refused whole**, and says so, so a phone doesn't send it for
  ever.
- **The server checks Cloudflare's login token itself** (`worker/access.ts`), so the data
  stays closed if the login page is ever switched off by mistake. Cloudflare's `ctx.access`
  doesn't work in a Worker that serves static files.
- **No new libraries.** The server is tested by running it with `wrangler dev`, and the
  few Cloudflare types are in `worker/cloudflare.d.ts`.
- **Previews** have a login rule by address (`*-menu-lock…`) on top of the one that covers
  the Worker, because that kind blocks WebSockets. The rule by address wins.

**The phones connected** (the fourth and last step):

- **What a phone shows** is the server's last state with its own unsent changes on top
  (`src/state/store.ts`). A change shows at once and is forgotten only when the server
  says it has it; until then it is in localStorage and is sent again under the same id.
- **The first phone to connect gives the household its plan.** A phone that comes later
  drops the plan it had before and shows the household's.
- **A dead connection is noticed** by asking for a sign of life when the app is looked at
  and every 25 seconds. After three seconds without one the header says "offline", with
  the number of changes to send.
- **Plan links, the Share button and the import from cooking-rs are gone.** An old link
  opens the app and changes nothing.
- **Two people changing the same thing**: the change that reaches the server last wins.
- **Updates were stuck** (found when the phones kept the Share button, 2026-12-27): a new
  version was downloaded but waited until every window was closed. It now takes over at
  once, and the app looks for one whenever it is looked at again.
- **Known limit**: two tabs open in one browser, both offline, can lose one tab's unsent
  changes, as they share the storage. The home-screen app has one.

## Roadmap phase 1: private hosting (started 2026-12-27)

- **`workers.dev`**, not a domain of our own (the user). Static files only until phase 2a.
- **Cloudflare builds from GitHub** (Workers Builds), so the public repo holds no deploy
  secret. Wrangler is run at a pinned version through `npx`, not added as a dependency.
- **Two Access rules**: the live address by hostname, because the per-Worker rule blocks
  WebSockets; previews by the per-Worker "Previews only" rule. Phase 2a must revisit the
  second one, or previews can't sync live.
- **An expired login** is noticed by asking for `sw.js` (since step D `/api/me`), which is never cached
  (`src/state/session.ts`): a redirect or a 401 shows "Sign in again" in the header. The
  link goes to `/signin`, which the service worker doesn't answer, so it reaches the
  login, and `public/_redirects` then returns to the app.
- **Live** at `menu-lock.lorenzocerrone.workers.dev` since 2026-12-27; the user reports it
  works.
- **The static version** on GitHub Pages is frozen; see phase 2a.
- **Login sessions** last a month for the live app; previews have their own Access
  application with the same policy.
- **Previews moved to Cloudflare**; the `pr-preview/` folder on `gh-pages` is gone.

## The roadmap after the rewrite (2026-12-27)

[`ROADMAP.md`](ROADMAP.md) holds the phases. What the user decided:

- The shared list comes before cooking mode. Both phones are iPhones.
- What a recipe needs stays on the list, struck through, until its meal is past; an extra
  leaves as soon as it is marked bought, unless it is on a day of the plan: then it
  stays struck through until that day has passed.
- When the plan needs more than was bought, the whole line comes back, as now.
- The day range stays per phone; the ticks are shared.

## Phase 1: design direction (2026-11-14)

The brief was: paper and receipt texture dominant, with a sprinkle of lockfile /
terminal touches. Three directions were built as real screens in a lab (A Notebook,
B Receipt, C Lockfile). **The user picked B on all fronts**, with one change: the plan
keeps B's clarity and takes notebook touches from A. A and C are deleted.

### Design rules

The [cut paper rules](#the-rules) of 2026-12-31 add to these, and win where they disagree.

- **Everything is a paper object on a grainy page.** The page is `bg-paper` with
  `.paper-grain`. Things on it are `bg-inset` cards with a hairline `border-rule-soft`,
  6px corners (`rounded-card`) and a hard 2px bottom edge (`shadow-card`); things that
  float above the page (the tab strip, a recipe card) use `shadow-lift`. No blurry
  shadows elsewhere.
- **Two voices.** Space Grotesk says what things are (titles, recipe and ingredient
  names). Space Mono says everything else: numbers, quantities, dates, captions, chips,
  tabs, actions.
- **Sienna is the only accent**: the current tab, today, bullets, "+ add" actions, a
  selected chip, the tick. Never for body text.
- **Recipes are taped index cards**: `.tape` at the top, tilted about ±0.8°, title in
  bold, a mono meta line. Filter chips are dashed outlines, solid sienna when on, with
  their count; an option that gives 0 is dimmed.
- **The grocery list is a till receipt** (`.receipt`): torn ends, "MENU.LOCK / resolved
  from N meals" at the top, aisles as spaced mono caps between dashed rules, a dotted
  leader from the name to the quantity, "LEFT TO BUY n / m", a barcode and a sign-off.
  A tick is a `Stamp`: the box gets a sienna check stamped in, the name is struck
  through and dimmed, and the row sinks to the bottom of its aisle.
- **The plan is a notebook page per planned day.** The date sits left of a sienna
  margin line (`.plan-margin`): mono weekday over a big day number; today's block is
  solid sienna, and the date is the button to add ("+" under it). Each meal is a
  ticket: a handle, its name, and a dashed stub with what is left to buy (step C).
  Days without meals are a single ruled row with the date and a "+".
- **The hand-drawn `Underline` belongs to the plan only**: under "Today", "Tomorrow"
  and the week headings. Using it elsewhere dilutes it.
- **Dashes mean "cut here"**: dashed rules separate sections of the receipt and outline
  chips. Solid hairlines are ruled paper.
- **The lockfile is seasoning, not structure**: the wordmark, mono captions ("8 meals ·
  14 days"), the receipt header, and dry copy in empty states (`menu.lock: nothing
  pinned yet`, `0 to buy. Suspicious.`). No line numbers, prompts or `[x]` boxes.
- **Motion**: one `spring` (src/ui/motion.ts) for anything that moves to a new place;
  transform and opacity only; the stamp has its own harder spring. `MotionConfig
  reducedMotion="user"` wraps the app, so every animation honours the system setting.
- **Tabs**: a paper strip with a sienna pill that slides to the current tab; floating
  at the bottom on phones, at the top from 720px.
- **Illustrations**: the 25 old SVGs have their title and cuisine drawn in, so they are
  cropped to the icon (`aspect-[8/3] object-top`). Redrawing them is the later
  illustration session of plan §10.

Where it lives: `src/styles/tokens.css` (colours, fonts, `--line`, the two shadows),
`src/styles/paper.css` (grain, receipt, tape, plan lines), `src/ui/` (`Shell`,
`PageTitle`, `Stamp`, `Underline`, `motion.ts`).

The lab that held the three directions, and then B's reference screens, is deleted:
phase 3 ported the screens into the real routes.

## Phase 3: screens at parity (2026-11-14)

Every page of plan §6 is built in the chosen design and wired to the store. Each box of
the parity checklist is covered by a unit test or a browser flow (`tests/e2e/`): the
seven flows of plan §8 plus drag and drop, keyboard reordering, clearing, the range,
extras, copying, the unknown recipe, garbage in the address, and the last plan coming
back. Not in this phase, by the plan: the installable PWA and offline (phase 5), and
the richer motion (phase 4).

How it is put together:

- **One store** (`src/state/store.ts`, a vanilla Zustand store so it is unit-tested
  without a browser): the plan, the grocery state and today. Every action goes through
  `src/lib` and then _settles_: past days drop off and ticks that no longer hold are
  dropped. `src/state/app.ts` creates it once from the URL and storage, saves it on
  every change, and moves "today" when the page is looked at again on a later date.
- **URL sync** (`src/state/urlSync.ts`): the store writes `?plan=` with `replace`; a
  plan that appears in the address (a link pasted into an open tab) is loaded. A plan
  that cannot be read is ignored and the address is rewritten.
- **Ticks were pruned against the current range** until 2026-12-27; see "Roadmap phase
  2a" for how they work now.
- **Recipe filters** are validated by the route itself (`queryFromSearch`), so a
  hand-edited address can't break the page. Opening a recipe drops them from the
  address; Back returns to the filtered list.
- **"Add to week" adds the recipe at the servings on the recipe page's stepper**
  (changed 2026-11-16, see "Bugs from the persona sweep"; it used to add the recipe's own).
- **Sheets** are Vaul drawers: a bottom sheet on phones, the same panel centred from
  720px. A second step ("Move to…") replaces the sheet's content instead of stacking a
  sheet on a sheet. No snap points: no sheet is long enough to need them.
- **Drag and drop** (dnd-kit) is by a handle on each meal, so a tap on the meal still
  opens its sheet and the page still scrolls under a finger. Dropping on a meal takes
  its place; dropping on a day adds to its end. The handle also works from the
  keyboard (Space, arrows, Space).
- **Extras suggestions** also match the singular of what was typed ("2 eggs" offers
  Egg), which cooking-rs did not.
- **Accessibility pass**: every tap target is at least 44px (so `--line`, the ruled
  line, grew from 2.25rem to 2.75rem and chips are 44px tall). Text colours pass AA on
  every surface in both themes, checked by `src/styles/tokens.test.ts`; for that the
  light theme's `--muted` went from `#7c6e54` to `#756649` and `--sienna` from `#a85e30`
  to `#9a5426`. `--faint` is now only for decoration and done things.
- **User-facing strings with a number or a date** come from `src/lib/format.ts`
  (captions, button labels, toasts); fixed labels are written where they are used.
- Biome's `noArrayIndexKey` is off: meals, steps and ingredient lines have no identity
  but their position.

## Bugs from the persona sweep: links and stored plans (2026-11-16)

Six agents, each playing a user (a parent of three, an engineer, a low-vision reader,
a couple sharing links, a first-time student, a designer), drove the production build.
What they found that loses data or breaks the app, and what changed:

- **"Add to week" carries the servings over.** Five of six set servings on a recipe page,
  added it, and got a grocery list for the recipe's own servings. The user chose to
  carry them over; the toast says so ("Added to tomorrow · serves 5").
- **A plan reaches at most `PLAN_HORIZON_DAYS` (365) ahead.** The planner draws every
  day up to the last planned one, so `9999-12-31` in a hand-edited link crashed the tab,
  and, being stored, kept crashing it. Later days are dropped when a plan is read, from a
  link or from storage, so a device that stored one heals on its next start.
- **A link is read meal by meal.** A day, meal or extra that can't be read is dropped
  and the rest kept; before, one bad meal lost the whole plan. Servings that make no
  sense fall back to the recipe's own; more than `MAX_SERVINGS` (99) are capped, in the
  steppers too. A plan with nothing readable at all is still "no plan".
- **A link whose days have all passed opens nothing**: the plan on this device stays,
  and a toast says "That plan's days have passed". It used to replace the plan with an
  empty one and drop every tick.
- **An unrelated plan starts with no ticks.** A link whose plan has no recipe in common
  with the one on this device (at start, or pasted into an open tab) clears the ticks, so
  nothing shows as bought that wasn't bought for it. A newer version of the same plan (a
  partner's update) keeps them, under the usual rules. When either plan has no recipes, a
  shared extra counts instead (2026-12-27): a list of extras alone lost its ticks at
  every reload.
- **Spelled-out servings equal to the recipe's own are stored as absent** when a plan is
  loaded, as the steppers already did.
- **A link typed into an open tab is recognised** even when the browser gives its entry
  the router's `history.state` (seen with Playwright's `goto`). urlSync now also keeps
  every `plan` the app itself put in the address: Back and Forward land on those, and any
  other is a link from outside. That list is in sessionStorage (2026-12-27), so Back after
  a reload doesn't take an older plan for a link and undo what was added since.
- **A typed extra that names a dictionary ingredient joins that ingredient's line**, in
  its aisle, whether or not a recipe needs it. Before, it joined only when a recipe
  did, else it got a line in Other under another tick key: a ticked "Milk" came back
  unticked when the recipe with milk was removed, and "Eggs" sat in Other.
- **Enter in the extras input picks an exact dictionary name or alias**, as tapping the
  suggestion would: "milk 2 l" adds up with the recipes' milk ("2.9 l") instead of
  "896 ml + 2 l". A unit stuck to its number is read ("pasta 500g").
- **Grams and ml are rounded before choosing the unit** ("1 kg", not "1000 g"), and an
  amount above 0 never shows as "0 g".
- **The grocery range names the month when it ends in another one** ("Today – Wed 20 Jan").
- **Sheets take the keyboard focus**, keep it while open (vaul's `autoFocus`), and give
  it back to what had it before, the button that opened them, when that is still there.
- **An ingredient can be marked `vegetarian: false`** in the dictionary for an animal
  product outside the Meat and Fish aisles. Gelatin is, so panna cotta is no longer
  "vegetarian". Rennet in hard cheeses is not marked: the household's call.
- **"Add to week" on desktop** is centred under the column (the button's `inline-flex`
  ignored `mx-auto`, so it sat in the bottom-left corner over the ingredients).
- **An address that is no page** ("#/shopping") shows "No such page" inside the app,
  with its tabs and a way back that keeps the plan.
- Small accessibility fixes: the grocery tab's count at full contrast and named
  "left to buy"; filter options named with their count ("Asian, 0 recipes"); the drag
  handle 44px wide.

## Any unit in a recipe; what doesn't add up is listed beside the total (2026-11-15)

The user wanted more freedom in how recipes write amounts: pastry needs precise grams
even for things sold by the piece, everyday cooking writes "1 mozzarella". They were
fine with a grocery line saying "Mozzarella 250 g + 1".

- **Changed rule** (plan §5.2–5.3, `CLAUDE.md`): a recipe line still names a dictionary
  key, but its amount may be in any unit: the known ones, the piece label, or a word of
  the recipe's own ("ball", "bunch", "zest"). What converts into the shopping unit is
  added up as before. What doesn't is no longer a validation error: the line keeps it
  `aside`, per serving, in its own unit (`quantify` in `src/lib/data.ts`).
- **Summed per unit** (`asideQuantity` in `src/lib/units.ts`): grams for any mass, ml
  for ml and l, pieces for a count, otherwise the unit as written (tsp, tbsp, cup,
  words). Scaled with the servings like any amount. The grocery line lists them after
  its total ("250 g + 1 ball + 2 tbsp"); pieces and words round up to whole ones, tsp,
  tbsp and cups keep two decimals. A word is grouped as written ("ball" and "balls"
  would be two).
- **Ticks** remember these amounts too, and drop when one grows.
- **A meal's editor** offers pieces and the line's own unit beside the units that add
  up, so "1 mozzarella" can be set for one meal.
- **A swap that converts no way** ("2 tbsp" of oil for salt sold by weight) now keeps
  the recipe's amount as written, beside the total, instead of becoming "to taste".
- `gr` is now a spelling of grams.
- The add-recipe skill keeps a recipe's own units where they matter (pastry grams, "1
  ball") and still prefers units that add up otherwise.

## Changing a meal's ingredient: one screen, and swaps keep a quantity (2026-11-15)

The user found replacing an ingredient unreliable and the editor too involved.

- **A swap carries the recipe's quantity over** (`carryOver` in `src/lib/changes.ts`):
  first as the recipe wrote it ("1 onion" becomes 1 red onion), then the same weight or
  volume (8 chicken thighs, 960 g, become 960 g of chicken breast), then the same number
  of pieces. Before, any swap whose written unit didn't fit the new ingredient became
  "to taste", so the grocery list lost the quantity. Only when nothing converts (2 tbsp
  of oil for salt sold by weight) is it still to taste.
- **One screen per ingredient.** Tapping an ingredient shows how much (amount, unit,
  Save on one row), "or use instead" (a search field), and Leave out / Undo change.
  Picking a replacement goes straight back to the list, already swapped: tap, type,
  pick. Before, a swap was tap, "Swap for another ingredient", type, pick, then Save on
  a second amount screen. An ingredient typed freely still asks for its quantity, and an
  added one still opens on its amount.
- **No silent dead end**: an ingredient the meal already has appears in the suggestions
  as "in this meal" (disabled), instead of not appearing at all. Enter picks the first
  suggestion.
- The back button reads "‹ Ingredients" (the sheet's title already names the recipe).

## Back and Forward never bring back an older plan (2026-11-15)

The user saw changes to the plan get lost: the first recipe added stayed, later ones
didn't, and a meal's ingredient change didn't reach the grocery list. The cause was
`src/state/urlSync.ts`: every history entry keeps the plan its address had when it was
left, and when Back or Forward (the phone's back gesture too) landed on one, the app
took that older plan for a link from outside and loaded it, undoing everything since.
The first meal survived because an entry from before it had no plan in the address,
and "no plan" was never loaded.

Now the store is the plan, and the address always follows it. A plan is loaded from the
address only when the address was changed from outside the app: a link typed or pasted
into an open tab makes a history entry without `history.state`, which the router sets on
every entry it makes. Opening the app with a link is unchanged (read once at start, in
`src/state/app.ts`). The same rule also covers a tab clicked before the address caught
up with the last change: it is rewritten instead of loaded. Browser tests:
`tests/e2e/history.spec.ts`.

## The household's own recipes (2026-11-14)

The user replaced the 25 placeholder recipes with their own list (Italian notes,
translated to English; they will edit the details themselves). 39 recipes:

- **The user's dishes** (author `Lorenzo`): 10 pastas, 4 risottos, 9 mains and one-dish
  meals, and the tiramisù. Amounts, times and steps were written by Claude from the
  standard version of each dish, for the user to correct. "Sughero finto" was read as
  _sugo finto_ (the meatless ragù); "wrap … proteina" uses chicken, the description says
  any protein works.
- **What the user asked Claude to add** (author `Claude`): 4 sides, 3 more desserts,
  3 salads, 5 dips and party dishes.
- **Course tags**: every recipe has one of `pasta`, `risotto`, `main`, `side`, `salad`,
  `dessert`, `party`, so the tag filter works as a course filter. `dinner`,
  `breakfast` and `soup` are no longer used.
- **Dictionary**: 59 new entries (130 in all). The old entries that no recipe uses are
  kept: they still help when typing extras and a meal's changes. Saffron is bought and
  counted in sachets.
- **Illustrations**: only the carbonara's is still used; the other 24 old SVGs are
  deleted (they are in the history) and the new recipes get the placeholder until the
  illustration session (plan §10).
- The browser tests now use `beef_stew_wine_olives` where they used `lentil_dal` (it has
  the same shape: 1 onion, garlic in cloves, salt to taste, serves 4).

## Typing an ingredient: suggestions that forgive (2026-11-14)

The user asked for more autocomplete wherever an ingredient is typed. `suggest`
(`src/lib/extras.ts`) now ranks the dictionary for what is being typed: names (or
aliases) that start with it, then a word of the name that does ("oil" finds Olive
oil), then names containing it, then near misses of the start of a word (one slip
from four letters, two from eight; "galric", "brocoli", "courgete"), then its letters
in order ("mlk"). Guesses need the right first letter, so they don't drown the real
matches. Singular and plural are the same; within a group the shorter name is first.
It is used by the grocery page's extras and by a meal's swap and add.

Also changed: in the extras line, a bare number now means pieces for an ingredient
that is counted ("2 courgettes" is two zucchini, "3 garlic" three cloves) and the
shopping unit otherwise ("flour 500" is 500 g). cooking-rs read every bare number as
the shopping unit, which made "2 onions" two grams.

## Standing decision: no users yet, so no compatibility burden (2026-11-14)

The user: "App has no users so no need to worry about breaking links or changing
schemas/legacy." Until they say otherwise, the wire format, the stored state and the
data schema can change without migrations, and features ship to the live site without
a staged rollout. The compatibility that already exists (reading cooking-rs links, the
one-time import of its stored plan) stays because it is built and tested, not because
it must: it can be removed when it gets in the way.

## After the rewrite: two additions the user asked for (2026-11-14)

Both go beyond the parity checklist and both add to the wire format, with the user's
agreement. Links without them are written exactly as before, so every older link still
reads the same; cooking-rs is gone, so nothing needs to read the new shapes but
menu.lock.

**Extras on a day** ("Salmon fillet, 2 fillets", "Leftover pizza").

Third version in a day. First "notes" (free text with a buy switch), then "ingredients
on a day" offered inside the meal picker; the user did not find them there, and asked
for an explicit "+ add an extra", treated like the grocery page's extras.

- A day's entry is a recipe or `{ item, buy? }`. `item` is an extra, exactly as on the
  grocery page: a dictionary ingredient with an optional amount and unit, or anything
  typed with a free-text quantity. On the wire the item is written like an extra:
  `{"item":{"name":"salmon","amount":2,"unit":"fillets"},"buy":true}`,
  `{"item":{"name":"Leftover pizza","quantity":null}}`.
- Every day card has "+ add a meal" and "+ add an extra". The extra sheet has the same
  one-line input as the grocery page (`ExtraInput`: "milk 1 l", fuzzy suggestions,
  Enter adds what was typed) and an "On the grocery list" switch, on by default: extras
  are things to buy. Switched off, the extra is on the plan only (leftovers). The meal
  picker has a row, "Not a recipe? Add an extra", that leads to the same sheet, which is
  also how an empty day gets one.
- With `buy`, it is on the grocery list like any extra (a listed ingredient in its
  aisle, summed with the recipes that use it and never scaled; a typed one in Other;
  both marked "extra"), and it is in the grocery page's Extras list with its day, where
  removing it takes it off the day.
- Its sheet on the plan edits how much of it and has the same switch.
- On the plan it has a ring where a recipe has a dot, then its quantity, and "plan
  only" when it is not to be bought.
- What makes it different from an extra without a day: it shows on that day, follows
  the grocery range, and drops off when the day passes.

**Changing a recipe for one planned meal** (the user picked: per meal, with all four
kinds of change).

- A planned recipe can carry `changes`, at most one per ingredient key: swap it for
  another dictionary ingredient, leave it out, set its amount, or add an ingredient.
  On the wire: `{"recipe":"lentil_dal","changes":[{"swap":"onion","for":"red_onion"},
  {"skip":"salt"},{"set":"garlic","amount":6,"unit":"clove"},{"add":"lemon","amount":1}]}`.
- The recipe file never changes. `applyChanges` (`src/lib/changes.ts`) gives the meal's
  own lines; the grocery list and the recipe page opened from that meal use them.
- Amounts in a change are for the recipe's own servings, which the change notes since
  2026-12-29 (above), and scale with the meal like every other line. The editor shows them for the meal's servings.
- A swap without an amount keeps the recipe's amount when it means something for the
  new ingredient (2 scallions become 2 onions); when it doesn't (2 tbsp of something
  sold by weight), the line becomes "to taste" rather than a wrong number.
- An ingredient that is not in the dictionary can be swapped in or added **as typed**
  (the user: the strict list collided with changing a meal on the fly). It has a name
  and a free-text quantity; on the grocery list it is a line in Other, for that recipe,
  with its quantities side by side: not added up, not scaled with the servings, not in
  its real aisle. On the wire: `{"swap":"onion","name":"Shallots","quantity":"3"}` and
  `{"addName":"Bay leaves","quantity":null}`. When the name is in the dictionary, the
  dictionary's entry is offered and "as typed" is not.
- **Recipe files stay strict** (closed world): that is what makes the grocery list add
  up. The slack is only in a meal's changes and in the grocery page's extras.
- A change that can't be read in a link is dropped; the rest of the plan is kept.
- "View recipe" from a planned meal opens `#/recipe/<id>?meal=<date>.<position>`, which
  shows that meal's servings and changes; the steps are always the recipe's own words.
- The meal's sheet reads top to bottom as the meal itself: when it is, how long it
  takes, the recipe's description, the servings, then its ingredients as this meal has
  them. Tapping an ingredient changes it in place. What is done to the meal as a whole
  (view the recipe and steps, move, remove) comes last. (The user found the first
  version, a sheet of actions with "Change ingredients" hidden behind a row, too blank:
  you were asked to change ingredients you could not see.)
- The plan says "changed" beside a meal that has changes.

## Phase 5: PWA and cutover (2026-11-14)

The app part:

- **Installable and offline** with `vite-plugin-pwa`: a generated service worker
  precaches everything (the app, the fonts, the 26 illustrations: 70 files, under 1 MB)
  and updates itself (`registerType: "autoUpdate"`: a new version installs and reloads
  the page, which loses nothing because the plan is in the address and in storage).
- **No navigation fallback.** Routing is in the hash, so the only page is `index.html`,
  and the worker never answers for addresses it doesn't own. That matters because the
  pull-request previews live inside the live app's scope (`/menu-lock/pr-preview/…`).
  **Preview builds get no service worker** (`VITE_PREVIEW` disables the plugin).
- **Icons**: `public/icons/icon.svg` (a padlock whose body is a list, on paper) is the
  source; `npm run icons` renders the 192, 512 and Apple touch PNGs, which are
  committed. The 512 is also declared maskable: the mark sits inside the safe zone.
- **Manifest**: name and short name `menu.lock`, standalone, background and theme
  colour `#efe8d8` (`--paper`). `index.html` keeps a dark `theme-color` for dark mode.
- **The cooking-rs import** (built in phase 2) now has its browser test: the plan in
  `cooking-rs.state` appears on the first start, without cooking-rs's ticks or range,
  and is never read again once menu.lock has stored its own state.
- `npm audit` reports low and moderate findings in the build-time dependencies of
  `workbox-build`; nothing of it ships in the app.

The cutover, done on 2026-11-14 after menu.lock went live (the user confirmed nobody
relied on the old site): cooking-rs's deployed site is now `redirect/index.html` from
that repo (also its `404.html`), which sends every old address to the same page here
with its plan and recipe filters, plus a `sw.js` that removes the old app's service
worker. The mapping is tested in that repo (`node redirect/test.mjs`).

The rewrite is complete. What the plan lists for later (§10): a tag-based set of
illustrations, hosting on Cloudflare, family sync, a better way to add recipes from the
phone.

## Phase 4: motion and personality (2026-11-14)

The brief kept motion to what serves the paper look, so this is a short list, each
piece small:

- **A recipe's illustration travels** between its card and its page, and back, and the
  tabs cross-fade: the browser's View Transitions, started by the router on the links
  that ask for it (`viewTransition` on the tab links and the recipe card;
  `router.shouldViewTransition = true` before going back). The tab strip is its own
  transition group, so it stays put. Rewriting the address after a plan or filter
  change never starts one. Browsers without View Transitions just switch pages.
- **A done thing is struck through by a line that draws itself** (`.strike` in
  `paper.css`): a ticked grocery line, a finished step. On wrapped text it draws across
  every line.
- **Numbers roll** to their new value (`Roll`): recipe amounts when the servings change,
  the Grocery tab's count, the receipt's "LEFT TO BUY".
- **Everything bought gets a stamp**: "ALL BOUGHT" lands on the receipt's barcode, with
  a longer buzz on phones that vibrate.
- **Meals arrive and leave** a day with a short slide; a meal being dragged is lifted
  (tilted, slightly larger, a deeper shadow) and a drop is felt.
- Left out on purpose: a token flying to the Plan tab (the tabs are hidden on the
  recipe page), a collapsing recipe header, days sliding as dates roll, per-aisle
  progress bars. None of them earned its complexity.

Checked:

- **Reduced motion**: Motion keeps only fades (`MotionConfig reducedMotion="user"`),
  CSS transitions are cut to nothing, and view transitions are switched off. A browser
  test runs a flow that way and asserts nothing is moving.
- **A slow phone** (Chromium with the CPU slowed 4×): ticking ten lines of a 43-line
  list first cost a long frame on almost every tick. A tick now re-renders only its own
  row (the list is memoised apart from the ticks, rows are `memo`), which left 2 long
  frames (about 100 ms at 4×) over ten ticks. Dragging a meal: frames of 60–80 ms at 4×.
  Filtering 25 cards and opening a recipe: 60–100 ms at 4×. Measured by hand, not in CI,
  where timing tests are flaky.

## Phase 2: data and logic (2026-11-14)

The data was migrated with `scripts/migrate-from-cooking-rs.ts`: 71 dictionary entries,
25 recipes, 25 illustrations. Nothing needed fixing by hand: every name matched, every
amount converts, and the `vegetarian` tag agreed with the ingredients on all 25 recipes.
As a cross-check, a plan holding all 25 recipes gives the same 71 summed amounts in
menu.lock as the same arithmetic on the old files. Authors are unchanged ("Claude").

Where things live: `src/lib/` (one module per concern, tests beside it),
`src/dataset.ts` (the bundled data, resolved once), `src/state/storage.ts` (localStorage).

Choices made while porting:

- **Wire format.** Reads every dated link cooking-rs wrote, and writes the same bytes
  back for the brief's example (tested). One unavoidable difference: Rust wrote float
  amounts as `1.0`, JavaScript writes `1`; both read both. The old weekday shape
  (`{"days": …}`) reads as "no plan", so the stored plan is used instead.
- **Catalog extras in links.** The `name` is looked up by key, display name or alias. Not
  found: a custom extra with the amount and unit as its text. Found but the amount does
  not convert for that ingredient: a custom extra under the dictionary's name, so nothing
  is mis-measured. The `note`, `optional` and `aisle` fields old extras could carry are
  ignored (the app never wrote them).
- **Name lookup** also tries the name with "es" added ("chopped tomato" finds Chopped
  tomatoes), on top of the old rules. Two entries that differ only by singular/plural
  are a validation error.
- **Grocery line** is one amount in one unit (`amount`, `unit`), plus `customQuantities`
  for hand-typed extras that joined it. `sources` are recipe **titles**; `extra` says an
  extra contributed. Sorting is by code point, as in cooking-rs, not by locale.
- **Ticks** (replaced in roadmap phase 2a) are stored as `{ key, amount, custom }`: the amount (3 decimals) and the
  custom quantity texts at tick time. A tick goes when the line needs a larger amount, an
  amount it didn't have, or a custom text it didn't have.
- **Plan operations** return a new plan, or the same object when nothing changes.
  `moveMeal` takes an optional position and `reorderMeal` moves within a day: both are
  for drag and drop in phase 3 (cooking-rs only had swap and move-to-end).
- **Filters in the URL** are an object of search params (`q`, `diet`, `by`, `cuisine`,
  `tag`, `time`) for the router to serialise. A comma inside a value is written `%2C`.
- **Stored state** falls back part by part: an unreadable plan becomes empty and the
  grocery state is kept, and the other way round. A newer `version` is refused whole.
- **The cooking-rs import** (plan §5.7, listed under phase 5) is already implemented and
  unit-tested in `src/state/storage.ts`; phase 5 only has to cover it in a browser test.
- **JSON Schemas** in `schema/` are generated from the Zod schemas (`npm run schema`); a
  test fails when they are stale. `.vscode/settings.json` wires them to the data files.
- **House style of the data files** is kept by the formatter for recipes (one ingredient
  per line). `data/ingredients.json` is excluded from formatting: one entry per line,
  longer than the line width, grouped by aisle.
- **Biome also formats Markdown** in this version, including this file and the skill.

## Phase 0: bootstrap (2026-11-14)

Versions at bootstrap: Vite 8, React 19, TypeScript 7, Tailwind 4, TanStack Router 1,
Zustand 5, Zod 4, Biome 2, Vitest 5, Playwright 1.63.

- **Code-based routes** (`src/router.tsx`), not TanStack's file-based routing: four
  routes don't need a code generator and a generated file in the repo.
- **`plan` is validated and retained at the root route** (`retainSearchParams`), so
  every `<Link>` carries it without each page knowing. A non-string `plan` reads as none.
- **Base path comes from `BASE_PATH`** at build time (default `/`); it only affects asset
  URLs. **Preview builds set `VITE_PREVIEW=pr-<n>`**, which names the storage key
  (`menu-lock.pr-<n>.state`) and shows "preview · pr-n" beside the wordmark.
- **`src/lib` purity is a lint error**, not a convention: a Biome override bans React,
  router, store and UI imports and the browser globals there.
- **`@playwright/test` is pinned exactly** (1.63.0) to match the Chromium pre-installed
  in cloud sessions. Bump it only together with that browser; CI installs its own.
- **dnd-kit is the classic `@dnd-kit/core` + `sortable`** (stable), not the newer
  `@dnd-kit/react` (0.x). Revisit when the planner drag is built in phase 3.
- **Fonts**: only the latin subsets, weights 400/500/700 (Grotesk) and 400/700 (Mono),
  imported in `src/main.tsx`.
- **vite-plugin-pwa is not installed yet**: it arrives with phase 5, so no service
  worker can cache a half-built app in the meantime.
- **Tokens are the cooking-rs palette unchanged** (`src/styles/tokens.css`). (Phase 1
  kept the palette and added the paper textures and the shell on top of it.)
- The icon in `public/icons/icon.svg` is a placeholder; real icons come with phase 5.

## Carried over from the plan

### Decided before the rewrite (do not reopen without the user)

| Topic         | Decision                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Name          | App: **menu.lock**. Repo and URL path: **`menu-lock`**.                                                                                 |
| Language      | TypeScript (strict).                                                                                                                    |
| UI            | React + Vite.                                                                                                                           |
| Hosting       | GitHub Pages (`<user>.github.io/menu-lock/`), with per-PR preview sites.                                                                |
| Recipes       | Static JSON files in the repo, added by the `add-recipe` skill.                                                                         |
| Ingredients   | **Closed world**: every recipe ingredient must exist in the ingredient dictionary. The skill adds missing ones to the dictionary first. |
| Grocery ticks | **One state: ticked.** No "have it at home", no "omitted", no "hide to taste" toggle.                                                   |
| Images        | Keep the 25 existing SVG illustrations. New recipes get a shared placeholder. A tag-based set is a later session.                       |
| Look          | Keep the parchment / ink / sienna paper style and Space Grotesk + Space Mono, and evolve it freely.                                     |
| Legacy links  | Only the current dated plan format is read. Older shapes are dropped.                                                                   |
| Old site      | Stays up until menu.lock reaches parity, then redirects to it, carrying the plan.                                                       |

### Deliberate differences from cooking-rs

1. No in-app recipe authoring (editor, paste, scaffolder: not ported).
2. Closed-world ingredients: recipes reference dictionary keys; every amount converts
   into the shopping unit, so each grocery line is one number in one unit.
3. Derived, not written: `vegetarian`, total time and filter options are computed.
4. Resolve once on load to `{ key, perServing, optional }`; the grocery list only
   multiplies and adds.
5. One schema (Zod) for types, validation and JSON Schema.
6. One grocery state: ticks, plus the day range.
7. Grocery rows: tap to tick, nothing else; "needed for" is shown inline.
8. Hash routing: no 404 fallback, no base-path bugs.
9. Self-hosted fonts.
10. Generated service worker (vite-plugin-pwa).
11. Short docs: `CLAUDE.md` and this file.
