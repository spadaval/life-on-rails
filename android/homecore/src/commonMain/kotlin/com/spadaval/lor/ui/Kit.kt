package com.spadaval.lor.ui

import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.widthIn
import androidx.compose.ui.text.style.TextAlign
import com.spadaval.lor.lab.labAnchor
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.TextButton
import androidx.compose.material3.ripple
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonColors
import androidx.compose.material3.ButtonDefaults
import androidx.compose.runtime.remember
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/*
 * The parts the agent page, the LoR panel, its blocks, the set-up card and the quick-send sheet
 * draw with (lor-rgx4, lor-gu38): the text sizes, the small button, Material's buttons in the
 * kit's shape, the text field, a section's head, and the
 * state lines (failed, unseen, unreachable with Retry, "N more"), and what a page says about its
 * service (lor-r36x): the full-page card, the stale banner, a section's card.
 */

/** The panels' body text: DESIGN.md's body, 15 sp. Everything a person reads in a panel is this size. */
val BodyText = Type.body

/** The panels' small print: DESIGN.md's small, 13 sp, muted. Asides, times, counts, why a list is empty. */
val SmallText = Type.bodySmall

/** The least a finger is asked to hit, each way (Android's and Material's 48 dp). */
val TouchTarget = 48.dp

/**
 * A small button: amber when [primary], else outlined; a disabled one is the same button at 45%.
 * It stays small, and its touch target is [TouchTarget] each way: the space around what is drawn
 * takes the press too. [chip] is a chip in a row to pick from (the quick-send sheet's projects):
 * a pill, one line, small print, and when disabled only its label dims (the fill and the edge stay).
 */
@Composable
fun Pill(text: String, primary: Boolean = false, enabled: Boolean = true, chip: Boolean = false, onClick: () -> Unit) {
    val shape = if (chip) Round.pill else Round.small
    val face = if (primary) Modifier.background(Or, shape) else Modifier.border(1.dp, if (enabled) Edge else Line, shape)
    val style = Type.button.copy(
        color = when {
            primary -> OnOr
            enabled -> Txt
            else -> Dim
        },
        fontSize = if (chip) 13.sp else 15.sp,
        fontWeight = if (primary) FontWeight.SemiBold else FontWeight.Normal,
    )
    val presses = remember { MutableInteractionSource() }
    Box(
        Modifier
            .defaultMinSize(TouchTarget, TouchTarget)
            .clickable(presses, indication = null, enabled = enabled, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text,
            style = style,
            maxLines = if (chip) 1 else Int.MAX_VALUE,
            modifier = (if (enabled || chip) Modifier else Modifier.alpha(0.45f))
                .then(face)
                .then(if (chip && !enabled) Modifier.alpha(0.45f) else Modifier)
                .clip(shape)
                .indication(presses, ripple())
                .padding(horizontal = if (chip) 12.dp else 14.dp, vertical = if (chip) 6.dp else 8.dp),
        )
    }
}

/**
 * DESIGN.md's three button levels as Material's buttons, for the app's screens, settings and
 * dialogs. Material draws its buttons as pills whatever the theme's shapes say, so these give them
 * [Round.small]; Material already makes each one's touch target 48 dp. One [PrimaryButton] a panel.
 */
@Composable
fun PrimaryButton(onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, content: @Composable RowScope.() -> Unit) =
    Button(onClick, modifier, enabled, shape = Round.small, content = content)

/** Every other action that commits something: outlined in Bulkhead Edge. */
@Composable
fun SecondaryButton(onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, content: @Composable RowScope.() -> Unit) =
    OutlinedButton(onClick, modifier, enabled, shape = Round.small, content = content)

/** Text only: amber for a row's own action, [DismissColors] for what closes or steps aside. */
@Composable
fun QuietButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    colors: ButtonColors = ButtonDefaults.textButtonColors(),
    content: @Composable RowScope.() -> Unit,
) = TextButton(onClick, modifier, enabled, shape = Round.small, colors = colors, content = content)

/** A text field: Instrument Well in [Round.small], edged, amber when focused, its [placeholder] dim; a [secret] one shows dots. */
@Composable
fun Field(value: String, placeholder: String, modifier: Modifier = Modifier, maxLines: Int = Int.MAX_VALUE, secret: Boolean = false, onChange: (String) -> Unit) {
    OutlinedTextField(
        value,
        onChange,
        modifier.fillMaxWidth(),
        placeholder = { Text(placeholder, color = Dim) },
        textStyle = BodyText,
        shape = Round.small,
        maxLines = maxLines,
        singleLine = maxLines == 1,
        visualTransformation = if (secret) PasswordVisualTransformation() else VisualTransformation.None,
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = Txt, unfocusedTextColor = Txt, cursorColor = Or,
            focusedContainerColor = Well, unfocusedContainerColor = Well,
            focusedBorderColor = Or.copy(alpha = 0.7f), unfocusedBorderColor = Edge,
        ),
    )
}

/**
 * DESIGN.md's segmented control on the phone: a Raised track in [Round.small] holding the
 * [options], each a full [TouchTarget] tall, the [chosen] one in the selection's amber.
 */
@Composable
fun Segmented(options: List<String>, chosen: Int, modifier: Modifier = Modifier, anchor: (Int) -> String? = { null }, pick: (Int) -> Unit) {
    Row(modifier.fillMaxWidth().background(Raised, Round.small)) {
        options.forEachIndexed { i, label ->
            val on = i == chosen
            Box(
                Modifier
                    .weight(1f)
                    .heightIn(min = TouchTarget)
                    .clip(Round.small)
                    .then(if (on) Modifier.selection() else Modifier)
                    .semantics { selected = on }
                    .clickable(role = Role.Tab) { pick(i) }
                    .then(anchor(i)?.let { Modifier.labAnchor(it) } ?: Modifier),
                contentAlignment = Alignment.Center,
            ) {
                Text(label, style = Type.button.copy(color = if (on) Txt else Mute), maxLines = 1, modifier = Modifier.padding(horizontal = 6.dp, vertical = 8.dp))
            }
        }
    }
}

/** A section's head: DESIGN.md's title, condensed caps, with a count or date at its end. */
@Composable
fun SectionHeader(title: String, right: String? = null) {
    Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 18.dp, top = 16.dp, bottom = 8.dp)) {
        Text(title.uppercase(), style = Type.title.copy(color = Txt, fontWeight = FontWeight.SemiBold), modifier = Modifier.weight(1f))
        right?.let { Text(it, style = Type.title) }
    }
}

/** Machinery that failed, the same everywhere (launcher polish 3.6): a coral dot and the reason in the muted colour. */
@Composable
fun Failed(text: String, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(6.dp).background(Bad, CircleShape))
        Text(text, style = SmallText, modifier = Modifier.padding(start = 8.dp))
    }
}

/** A source a list can't see, or why it is empty, in place of its rows. */
@Composable
fun Unseen(text: String) {
    Text(text, style = SmallText, modifier = Modifier.padding(horizontal = 18.dp, vertical = 4.dp))
}

/** Why LoR can't be read, with a Retry that reads at once ([retrying] while that read runs). */
@Composable
fun Unreachable(text: String, retrying: Boolean, onRetry: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 18.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(6.dp).background(Bad, CircleShape))
        Text(text, style = SmallText, modifier = Modifier.weight(1f).padding(start = 8.dp, end = 10.dp))
        Pill(if (retrying) "Trying…" else "Retry", enabled = !retrying, onClick = onRetry)
    }
}

/**
 * A button at full size: [TouchTarget] tall, amber when [primary], else outlined. For a sheet's or a
 * full-page card's own actions, where [Pill] would be too small a thing to aim at.
 */
@Composable
fun ActionButton(text: String, modifier: Modifier = Modifier, primary: Boolean = false, enabled: Boolean = true, onClick: () -> Unit) {
    val shape = Round.small
    Box(
        modifier
            .defaultMinSize(minWidth = 96.dp, minHeight = TouchTarget)
            .alpha(if (enabled) 1f else 0.45f)
            .then(if (primary) Modifier.background(Or, shape) else Modifier.border(1.dp, Edge, shape))
            .clip(shape)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 20.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = Type.button.copy(color = if (primary) OnOr else Txt, fontWeight = if (primary) FontWeight.SemiBold else FontWeight.Medium), maxLines = 1)
    }
}

/**
 * A page that has nothing to show (lor-r36x): one card in its middle saying what is wrong and the
 * one thing that fixes it. Nothing else is drawn with it: no sections, no capture button.
 */
@Composable
fun GateCard(title: String, body: String, action: String, modifier: Modifier = Modifier, busy: Boolean = false, onAction: () -> Unit) {
    Box(modifier.fillMaxSize().padding(horizontal = 20.dp), contentAlignment = Alignment.Center) {
        Column(
            Modifier.widthIn(max = 400.dp).fillMaxWidth().panel(StateFill, Round.large).padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(title, style = BodyText.copy(fontSize = 19.sp, lineHeight = 24.sp, fontWeight = FontWeight.Medium), textAlign = TextAlign.Center)
            Text(body, style = BodyText.copy(color = Mute, lineHeight = 21.sp), textAlign = TextAlign.Center, modifier = Modifier.padding(top = 8.dp, bottom = 20.dp))
            Box(Modifier.labAnchor("gate-action")) { ActionButton(if (busy) "Trying…" else action, primary = true, enabled = !busy, onClick = onAction) }
        }
    }
}

/** A page whose first read is under way: one quiet line in its middle. */
@Composable
fun GateWait(text: String, modifier: Modifier = Modifier) {
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(text, style = BodyText.copy(color = Mute)) }
}

/**
 * The one line over a page that shows what it last read (lor-r36x): how old that is, and Retry.
 * The whole banner takes the press.
 */
@Composable
fun StaleBanner(text: String, retrying: Boolean, onRetry: () -> Unit) {
    Row(
        Modifier
            .padding(horizontal = 10.dp, vertical = 4.dp)
            .fillMaxWidth()
            .heightIn(min = TouchTarget)
            .background(Raised, Round.medium)
            .clip(Round.medium)
            .clickable(enabled = !retrying, role = Role.Button, onClickLabel = "Retry", onClick = onRetry)
            .labAnchor("stale-banner")
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, style = SmallText, modifier = Modifier.weight(1f, fill = false))
        Text(" · ", style = SmallText.copy(color = Dim))
        Text(if (retrying) "Trying…" else "Retry", style = Type.button.copy(color = if (retrying) Mute else Or, fontSize = 13.sp))
    }
}

/**
 * A section of a page as one card: its head, then its rows, on [StateFill] so it stands off the
 * page by tone. Sections sit 12 dp apart, so a page reads as a few things and not one column of text.
 */
@Composable
fun SectionCard(title: String, right: String? = null, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.padding(horizontal = 10.dp, vertical = 6.dp).fillMaxWidth().panel(StateFill).padding(bottom = 10.dp)) {
        SectionHeader(title, right)
        content()
    }
}

/** Something a page tried and couldn't do, outside any row (open T3, open the dashboard): the error container's own tone. */
@Composable
fun Notice(text: String?) {
    text ?: return
    Text(
        text,
        style = SmallText.copy(color = Txt),
        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp).fillMaxWidth().background(BadPlate, Round.small).padding(horizontal = 12.dp, vertical = 10.dp),
    )
}

/** "N more" under a block's rows; a tap moves the grid to the panel that shows them all, when the layout has one. */
@Composable
fun More(count: Int, onClick: (() -> Unit)?) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .padding(horizontal = 18.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("$count more", style = SmallText.copy(color = if (onClick != null) Txt else Mute))
    }
}

/** A row of a dropdown menu. */
@Composable
fun MenuItem(text: String, onClick: () -> Unit) {
    DropdownMenuItem(text = { Text(text, style = BodyText, maxLines = 1, overflow = TextOverflow.Ellipsis) }, onClick = onClick)
}
