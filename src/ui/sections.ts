// Community, local offers, footer, and recipe dialog views.
import { pluralize } from "../logic.js";
import {
  AREAS,
  ariaBool,
  findDish,
  highlights,
  seedDishes,
  type Dish,
  type FeedItem,
  type Offer,
} from "./data";
import { baseEngagement, visibleFeed, visibleOffers } from "./derive";
import { Msg } from "./model";
import type { AppModel } from "./model";
import type { Html } from "effect/ui/html";

export type H = Html.H<Msg>;

export const heartIcon = (h: H) =>
  h.svg.class("icon").attr("viewBox", "0 0 24 24").attr("aria-hidden", "true").children(
    h.path.attr("d", "M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"),
  );

export const bookmarkIcon = (h: H) =>
  h.svg.class("icon").attr("viewBox", "0 0 24 24").attr("aria-hidden", "true").children(
    h.path.attr("d", "M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"),
  );

export const copyIcon = (h: H) =>
  h.svg.class("icon").attr("viewBox", "0 0 24 24").attr("aria-hidden", "true").children(
    h.rect.attr("x", "9").attr("y", "9").attr("width", "11").attr("height", "11").attr("rx", "2"),
    h.path.attr("d", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"),
  );

export const checkIcon = (h: H) =>
  h.svg.class("icon").attr("viewBox", "0 0 24 24").attr("aria-hidden", "true").children(
    h.path.attr("d", "M20 6 9 17l-5-5"),
  );

function highlightsBlock(h: H) {
  return h.div.class("highlights").attr("aria-label", "Chef highlights").children(
    h.div.class("highlights-grid").attr("id", "highlights-grid").children(
      highlights.map((highlight, index) => {
        const dish = seedDishes.find((item) => item.id === highlight.dishId);
        if (!dish) return null;
        const firstName = highlight.name.replace(/^Chef\s+/i, "").split(" ")[0];
        return h.article
          .class("highlight-card", index === 0 && "highlight-card--dark", `theme-${highlight.theme}`)
          .children(
            h.div.class("highlight-art").attr("aria-hidden", "true").children(
              h.span.class("highlight-emoji").children(highlight.emoji),
            ),
            h.div.class("highlight-body").children(
              h.p.class("eyebrow").children(highlight.period),
              h.h3.children(highlight.name),
              h.p.class("highlight-kitchen").children(highlight.kitchen),
              h.p.class("highlight-quote").children(`“${highlight.quote}”`),
              h.button
                .class("highlight-link")
                .attr("type", "button")
                .attr("data-select-dish", dish.id)
                .on("click", () => Msg.DishClicked({ dishId: dish.id }))
                .children(`See ${firstName}’s dish `, h.span.attr("aria-hidden", "true").children("→")),
            ),
          );
      }),
    ),
  );
}

function feedCard(h: H, m: AppModel, item: FeedItem) {
  const dish = findDish(m, m.searchDishes, item.dishId);
  if (!dish) return null;
  const isChef = item.kind === "chef";
  const supported = m.feedSupport.includes(item.id);
  const count = baseEngagement(item) + (supported ? 1 : 0);
  const badge = item.local
    ? item.recipePost
      ? "New recipe"
      : "Your note"
    : isChef
      ? "Chef’s test"
      : item.isNew
        ? "New"
        : "Tasting note";
  const fresh = Boolean(item.local || item.isNew || isChef);
  const placeLine = isChef
    ? [item.place || dish.cuisine, item.stage].filter(Boolean).join(" · ")
    : [item.place || dish.cuisine, dish.country].filter(Boolean).join(" · ");
  const tags = item.tags ?? [];
  const supportLabel = supported ? (isChef ? "Backed" : "Liked") : isChef ? "Back this dish" : "Like";
  return h.article
    .class("feed-card card")
    .attr("data-feed-id", item.id)
    .attr("tabindex", "-1")
    .attr("aria-labelledby", `feed-author-${item.id}`)
    .children(
      h.span.class("feed-badge", fresh && "feed-badge--fresh").children(badge),
      h.header.class("feed-head").children(
        h.span.class("avatar", `theme-${item.theme}`).attr("aria-hidden", "true").children(item.avatar),
        h.div.children(
          h.h3.attr("id", `feed-author-${item.id}`).children(item.author),
          h.p.children(`${item.role} · ${item.time}`),
        ),
      ),
      h.button
        .class("feed-dish")
        .attr("type", "button")
        .attr("data-select-dish", dish.id)
        .attr("aria-label", `Select ${dish.name} to view its recipe`)
        .on("click", () => Msg.DishClicked({ dishId: dish.id }))
        .children(
          h.span.class("feed-dish-emoji", `theme-${dish.theme}`).attr("aria-hidden", "true").children(dish.emoji),
          h.span.class("feed-dish-copy").children(
            h.strong.children(dish.name),
            h.small.children(placeLine),
          ),
          h.span.class("feed-dish-go").attr("aria-hidden", "true").children("Recipe →"),
        ),
      h.p.class("feed-note").children(item.note),
      tags.length
        ? h.div.class("post-tags", "feed-tags").children(
            tags.map((tag) => h.span.class("tag").children(tag)),
          )
        : null,
      h.footer.class("feed-foot").children(
        h.button
          .class("support-btn", supported && "is-active")
          .attr("type", "button")
          .attr("data-support-feed", item.id)
          .attr("aria-pressed", ariaBool(supported))
          .on("click", () => Msg.SupportToggled({ id: item.id }))
          .children(
            heartIcon(h),
            h.span.class("support-label").children(supportLabel),
            h.span.class("support-count").children(String(count)),
          ),
        h.span.class("feed-foot-note").children(isChef ? "Help shape the dish" : "Tasting note"),
      ),
    );
}

export function communitySection(h: H, m: AppModel) {
  const visible = visibleFeed(m);
  const cards = visible.map((item) => feedCard(h, m, item)).filter(Boolean);
  return h.section
    .class("section", "community", "section-panel")
    .attr("id", "community")
    .attr("role", "tabpanel")
    .attr("aria-labelledby", "tab-community")
    .attr("data-section-panel", "")
    .attr("hidden", m.section !== "community" ? "" : undefined)
    .children(
      h.div.class("container").children(
        h.div.class("section-head").children(
          h.div.children(
            h.p.class("eyebrow").children("Community table"),
            h.h2.attr("id", "community-title").children("What’s new, what’s loved, who’s cooking."),
            h.p.children("Follow honest tasting notes, back a chef’s test dish, and add your own bite to the table."),
          ),
          h.span
            .class("section-count")
            .attr("id", "feed-count")
            .attr("aria-live", "polite")
            .children(pluralize(visible.length, "post")),
        ),
        highlightsBlock(h),
        h.div.class("feed-layout").children(
          h.div.class("feed-main").children(
            h.div.class("feed-toolbar").children(
              h.div
                .class("segmented")
                .attr("id", "feed-tabs")
                .attr("role", "group")
                .attr("aria-label", "Feed view")
                .children(
                  (["popular", "new"] as const).map((tab) => {
                    const active = m.feedTab === tab;
                    return h.button
                      .class("segment", active && "is-active")
                      .attr("type", "button")
                      .attr("data-feed-tab", tab)
                      .attr("aria-pressed", ariaBool(active))
                      .on("click", () => Msg.FeedTabChanged({ tab }))
                      .children(tab === "popular" ? "Popular" : "New");
                  }),
                ),
              h.p.class("feed-toolbar-note").children("Tap any dish to open its recipe and steps."),
            ),
            h.div.class("feed-grid").attr("id", "feed-grid").children(
              cards.length
                ? cards
                : h.p.class("search-empty").children("No posts yet. Share the first note."),
            ),
          ),
          h.aside.class("community-aside").children(
            h.form
              .class("composer", "card")
              .attr("id", "post-form")
              .attr("novalidate", "")
              .on("submit", Msg.PostSubmitted(), { preventDefault: true })
              .children(
                h.p.class("eyebrow", "eyebrow--terracotta").children("Add to the table"),
                h.h3.children("Share a tasting note"),
                h.div.class("field").children(
                  h.label.attr("for", "post-name").children("Your name ", h.span.children("optional")),
                  h.input
                    .attr("id", "post-name")
                    .attr("type", "text")
                    .attr("maxlength", "30")
                    .attr("placeholder", "e.g. Sam")
                    .attr("autocomplete", "name")
                    .value(m.postAuthor)
                    .on("input", ({ value }) => Msg.PostAuthorChanged({ value })),
                ),
                h.div.class("field").children(
                  h.label.attr("for", "post-dish").children("What did you eat?"),
                  h.select
                    .attr("id", "post-dish")
                    .attr("required", "")
                    .attr("aria-invalid", m.postErrorField === "dish" ? "true" : undefined)
                    .value(m.postDishId)
                    .on("change", ({ value }) => Msg.PostDishChanged({ value }))
                    .children(
                      h.option.attr("value", "").children("Choose a dish"),
                      [...m.localRecipes, ...(m.dbDishes.length ? m.dbDishes : seedDishes), ...m.extraDishes]
                        .filter((dish, index, list) => list.findIndex((item) => item.id === dish.id) === index)
                        .map((dish: Dish) =>
                          h.option.attr("value", dish.id).children(`${dish.name} — ${dish.country}`),
                        ),
                    ),
                ),
                h.div.class("field").children(
                  h.label.attr("for", "post-note").children("Your note"),
                  h.textarea
                    .attr("id", "post-note")
                    .attr("rows", "4")
                    .attr("maxlength", "240")
                    .attr("placeholder", "What made it memorable?")
                    .attr("required", "")
                    .attr("aria-invalid", m.postErrorField === "note" ? "true" : undefined)
                    .value(m.postNote)
                    .on("input", ({ value }) => Msg.PostNoteChanged({ value })),
                ),
                h.p.class("form-hint").children("One honest bite. Skip the score out of ten."),
                h.p
                  .class("form-error")
                  .attr("id", "post-error")
                  .attr("role", "alert")
                  .attr("hidden", m.postError ? undefined : "")
                  .children(m.postError),
                h.button.class("btn", "btn--primary", "btn--full").attr("type", "submit").children("Post my note"),
                h.p.class("form-alt").children(
                  "Have a full dish to share? ",
                  h.button
                    .class("link-btn")
                    .attr("type", "button")
                    .attr("data-open-submit", "")
                    .on("click", () => Msg.SubmitDialogOpened())
                    .children("Submit a recipe"),
                ),
              ),
            h.div.class("house-rules", "card").children(
              h.p.class("eyebrow", "eyebrow--terracotta").children("House rules"),
              h.ul.children(
                h.li.children("Say what you tasted, not who you are mad at."),
                h.li.children("One honest note beats a score out of ten."),
                h.li.children("Keep private details out. This is a public table."),
              ),
            ),
          ),
        ),
      ),
    );
}

function offerCard(h: H, m: AppModel, offer: Offer) {
  const saved = m.savedOffers.includes(offer.id);
  const copyState = m.copy && m.copy.code === offer.code ? m.copy.status : null;
  return h.article
    .class("offer-card", `theme-${offer.theme}`)
    .attr("data-offer-id", offer.id)
    .children(
      h.div.class("offer-top").children(
        h.span.class("offer-emoji").attr("aria-hidden", "true").children(offer.emoji),
        h.button
          .class("save-btn", saved && "is-saved")
          .attr("type", "button")
          .attr("data-save-offer", offer.id)
          .attr("aria-pressed", ariaBool(saved))
          .on("click", () => Msg.OfferSaveToggled({ id: offer.id }))
          .children(bookmarkIcon(h), h.span.class("save-label").children(saved ? "Saved" : "Save offer")),
      ),
      h.div.class("offer-body").children(
        h.p.class("offer-restaurant").children(
          offer.restaurant,
          " ",
          h.span.children(`· ${offer.kind} · ${offer.area}`),
        ),
        h.h3.children(offer.title),
        h.p.class("offer-desc").children(offer.description),
        h.p.class("offer-terms").children(offer.terms),
      ),
      h.div.class("offer-footer").children(
        h.button
          .class("code-btn", copyState === "copied" && "is-copied", copyState === "error" && "is-copy-error")
          .attr("type", "button")
          .attr("data-copy-code", offer.code)
          .attr("data-offer-id", offer.id)
          .attr("aria-label", `Copy promo code ${offer.code} from ${offer.restaurant}`)
          .on("click", () => Msg.CopyCode({ code: offer.code, offerId: offer.id }))
          .children(
            h.span.class("code-text").children(offer.code),
            h.span.class("copy-text").children(
              copyState === "copied"
                ? [checkIcon(h), h.span.children("Copied")]
                : copyState === "error"
                  ? h.span.children("Copy failed")
                  : [copyIcon(h), h.span.children("Copy")],
            ),
          ),
        h.span.class("offer-stamp").children("Demo offer"),
      ),
    );
}

export function localSection(h: H, m: AppModel) {
  const visible = visibleOffers(m);
  return h.section
    .class("section", "local", "section-panel")
    .attr("id", "local")
    .attr("role", "tabpanel")
    .attr("aria-labelledby", "tab-local")
    .attr("data-section-panel", "")
    .attr("hidden", m.section !== "local" ? "" : undefined)
    .children(
      h.div.class("container").children(
        h.div.class("section-head").children(
          h.div.children(
            h.p.class("eyebrow").children("Around the corner"),
            h.h2.attr("id", "local-title").children("Local kitchens, little extras."),
            h.p.children("A small taste of what is nearby. Save an offer, copy the code, and show it at the table."),
          ),
          h.span.class("section-count").children(
            h.strong.attr("id", "offer-save-count").children(String(m.savedOffers.length)),
            " saved",
          ),
        ),
        h.div.class("area-row").children(
          h.div
            .class("area-filters")
            .attr("id", "area-filters")
            .attr("role", "group")
            .attr("aria-label", "Filter offers by area")
            .children(
              AREAS.map((area) => {
                const active = m.activeArea === area;
                return h.button
                  .class("area-chip", active && "is-active")
                  .attr("type", "button")
                  .attr("data-area", area)
                  .attr("aria-pressed", ariaBool(active))
                  .on("click", () => Msg.AreaChanged({ area }))
                  .children(area === "all" ? "All areas" : area);
              }),
            ),
          h.p.class("demo-note").children("Sample offers from fictional kitchens."),
        ),
        h.div.class("offers-grid").attr("id", "offers-grid").children(
          visible.map((offer) => offerCard(h, m, offer)),
        ),
      ),
    );
}

export function footer(h: H) {
  return h.footer.class("site-footer").children(
    h.div.class("container", "footer-inner").children(
      h.div.children(
        h.div.class("footer-brand").children(
          h.span.class("brand-mark").attr("aria-hidden", "true").children("F"),
          " Foodienod",
        ),
        h.p.class("footer-tagline").children("Where food lovers, chefs, and kitchens meet."),
      ),
      h.p
        .class("footer-note")
        .children(
          "Early prototype. Sample people, chefs, kitchens, dishes, and offers are fictional. Notes, recipes, likes, and saves stay in this browser. The web app is installable on mobile as a PWA.",
        ),
    ),
  );
}

export function submitDialog(h: H, m: AppModel) {
  const s = m.submit;
  const invalid = (field: string) => (m.submitErrorField === field ? "true" : undefined);
  return h.dialog
    .class("submit-dialog")
    .attr("id", "submit-dialog")
    .attr("aria-labelledby", "submit-title")
    .modal(s.open)
    .on("cancel", Msg.SubmitDialogClosed())
    // A click on the dialog itself is a backdrop click. Clicks inside the form
    // stop at the form's no-op handler, so they never reach this one.
    .on("click", Msg.SubmitDialogClosed())
    .children(
      h.form
        .class("submit-shell")
        .attr("id", "submit-form")
        .attr("novalidate", "")
        .on("click", () => undefined)
        .on("submit", Msg.RecipeSubmitted(), { preventDefault: true })
        .children(
          h.div.class("submit-head").children(
            h.div.children(
              h.p.class("eyebrow", "eyebrow--terracotta").children("Add to Foodienod"),
              h.h2.attr("id", "submit-title").children("Share a recipe"),
              h.p.children(
                "Tell us the dish, where it comes from, and the story behind it. It will be saved in this browser for this prototype.",
              ),
            ),
            h.button
              .class("dialog-close")
              .attr("type", "button")
              .attr("data-close-submit", "")
              .attr("aria-label", "Close recipe form")
              .on("click", () => Msg.SubmitDialogClosed())
              .children(
                h.svg.class("icon").attr("viewBox", "0 0 24 24").attr("aria-hidden", "true").children(
                  h.path.attr("d", "M18 6 6 18M6 6l12 12"),
                ),
              ),
          ),
          h.div.class("submit-grid").children(
            h.div.class("field").children(
              h.label.attr("for", "submit-name").children("Dish name"),
              h.input
                .attr("id", "submit-name")
                .attr("type", "text")
                .attr("maxlength", "60")
                .attr("placeholder", "e.g. Lemon Orzo")
                .attr("required", "")
                .attr("aria-invalid", invalid("name"))
                .value(s.name)
                .on("input", ({ value }) => Msg.SubmitFieldChanged({ field: "name", value })),
            ),
            h.div.class("field").children(
              h.label.attr("for", "submit-author").children("Your name ", h.span.children("optional")),
              h.input
                .attr("id", "submit-author")
                .attr("type", "text")
                .attr("maxlength", "30")
                .attr("placeholder", "e.g. Sam")
                .attr("autocomplete", "name")
                .value(s.author)
                .on("input", ({ value }) => Msg.SubmitFieldChanged({ field: "author", value })),
            ),
            h.div.class("field").children(
              h.label.attr("for", "submit-country").children("Country"),
              h.input
                .attr("id", "submit-country")
                .attr("type", "text")
                .attr("maxlength", "40")
                .attr("placeholder", "e.g. Greece")
                .attr("required", "")
                .attr("aria-invalid", invalid("country"))
                .value(s.country)
                .on("input", ({ value }) => Msg.SubmitFieldChanged({ field: "country", value })),
            ),
            h.div.class("field").children(
              h.label.attr("for", "submit-origin").children("Origin or region ", h.span.children("optional")),
              h.input
                .attr("id", "submit-origin")
                .attr("type", "text")
                .attr("maxlength", "60")
                .attr("placeholder", "e.g. Crete")
                .value(s.origin)
                .on("input", ({ value }) => Msg.SubmitFieldChanged({ field: "origin", value })),
            ),
            h.div.class("field", "field--wide").children(
              h.label.attr("for", "submit-story").children("Story behind the dish"),
              h.textarea
                .attr("id", "submit-story")
                .attr("rows", "2")
                .attr("maxlength", "360")
                .attr("placeholder", "Where did it come from? Who taught you to make it?")
                .attr("required", "")
                .attr("aria-invalid", invalid("story"))
                .value(s.story)
                .on("input", ({ value }) => Msg.SubmitFieldChanged({ field: "story", value })),
            ),
            h.div.class("field", "field--wide").children(
              h.label
                .attr("for", "submit-ingredients")
                .children("Ingredients ", h.span.children("one per line: Ingredient | amount")),
              h.textarea
                .attr("id", "submit-ingredients")
                .attr("rows", "5")
                .attr("placeholder", "Orzo | 200 g\nLemon | 1, zested and juiced\nFeta | 100 g, crumbled")
                .attr("required", "")
                .attr("aria-invalid", invalid("ingredients"))
                .value(s.ingredients)
                .on("input", ({ value }) => Msg.SubmitFieldChanged({ field: "ingredients", value })),
            ),
            h.div.class("field", "field--wide").children(
              h.label.attr("for", "submit-steps").children("Steps ", h.span.children("one step per line")),
              h.textarea
                .attr("id", "submit-steps")
                .attr("rows", "5")
                .attr(
                  "placeholder",
                  "Boil the orzo until just tender.\nToss with lemon, olive oil, and feta.\nFinish with herbs and black pepper.",
                )
                .attr("required", "")
                .attr("aria-invalid", invalid("steps"))
                .value(s.steps)
                .on("input", ({ value }) => Msg.SubmitFieldChanged({ field: "steps", value })),
            ),
          ),
          h.p
            .class("form-error")
            .attr("id", "submit-error")
            .attr("role", "alert")
            .attr("hidden", m.submitError ? undefined : "")
            .children(m.submitError),
          h.div.class("submit-actions").children(
            h.p.class("form-hint").children("Minimum 2 ingredients and 3 steps. Saved only on this device for now."),
            h.div.class("submit-buttons").children(
              h.button
                .class("btn", "btn--ghost")
                .attr("type", "button")
                .attr("data-close-submit", "")
                .on("click", () => Msg.SubmitDialogClosed())
                .children("Cancel"),
              h.button.class("btn", "btn--primary").attr("type", "submit").children("Publish recipe"),
            ),
          ),
        ),
    );
}
