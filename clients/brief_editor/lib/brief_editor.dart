import 'package:flutter/material.dart';

/// Matches src/lib/prompt.ts. Both Dart and JS measure UTF-16 code units.
const promptLimit = 10000;

class Improvement {
  final String label;
  final String instruction;
  const Improvement(this.label, this.instruction);
}

const _booking = Improvement('Protect bookings',
    'Prevent overlapping reservations. Test two customers requesting the last available slot at the same time.');
const _inventory = Improvement('Keep stock accurate',
    'Store inventory changes durably and verify quantities after a restart and simultaneous orders.');
const _access = Improvement('Separate accounts',
    'Check ownership on every request and test that one customer cannot read or change another customer’s records.');
const _mobile = Improvement('Improve mobile layout',
    'Test small screens, text scaling and keyboard navigation. Keep every control reachable without horizontal scrolling.');
const _cost = Improvement('Control usage costs',
    'Show the estimated cost before work starts. Reserve prepaid credits once and stop when the approved limit is reached.');
const _recovery = Improvement('Recover interrupted work',
    'Make retries idempotent and preserve customer progress if a connection drops or a worker restarts.');

List<Improvement> suggestions(String brief) {
  final text = brief.toLowerCase();
  return [
    if (RegExp(r'book|reserv|appoint|schedul|slot').hasMatch(text)) _booking,
    if (RegExp(r'inventory|stock|shop|warehouse|order').hasMatch(text)) _inventory,
    if (RegExp(r'account|login|sign.in|tenant|staff|admin').hasMatch(text)) _access,
    if (RegExp(r'credit|subscription|meter|paid|billing').hasMatch(text)) _cost,
    _mobile, _recovery, _access, _cost,
  ].toSet().where((item) => !brief.contains(item.instruction)).take(3).toList();
}

/// Null means the full addition will not fit. Never split a code point or
/// rewrite the original brief. A repeat is a no-op.
String? appendImprovement(String brief, Improvement item) {
  if (brief.contains(item.instruction)) return brief;
  final next = brief.isEmpty ? item.instruction : '$brief\n\n${item.instruction}';
  return next.length <= promptLimit ? next : null;
}

/// The surrounding authenticated customer flow owns the controller, session
/// persistence and submission. This widget never calls a build or billing API.
class BriefEditor extends StatefulWidget {
  const BriefEditor({super.key, required this.controller});
  final TextEditingController controller;
  @override
  State<BriefEditor> createState() => _BriefEditorState();
}

class _BriefEditorState extends State<BriefEditor> {
  final focus = FocusNode();
  bool overflow = false;
  @override
  void dispose() {
    focus.dispose();
    super.dispose();
  }

  void insert(Improvement item) {
    final controller = widget.controller;
    final next = appendImprovement(controller.text, item);
    setState(() => overflow = next == null);
    if (next == null) return;
    controller.value = TextEditingValue(
      text: next,
      selection: TextSelection.collapsed(offset: next.length),
    );
    focus.requestFocus();
  }

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<TextEditingValue>(
    valueListenable: widget.controller,
    builder: (context, value, _) {
      final tooLong = value.text.length > promptLimit;
      final items = suggestions(value.text);
      return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        if (items.isNotEmpty) ...[
          const Text('Quick improvements'),
          Wrap(spacing: 12, children: [
            for (final item in items)
              Tooltip(message:item.instruction, child:TextButton(
                style: TextButton.styleFrom(
                  foregroundColor: Theme.of(context).brightness == Brightness.dark
                      ? const Color(0xffe8a77e) : const Color(0xff943f20),
                  shape: const RoundedRectangleBorder(),
                  padding: EdgeInsets.zero,
                  textStyle: const TextStyle(decoration:TextDecoration.underline),
                ),
                onPressed: value.composing.isValid && !value.composing.isCollapsed
                    ? null : () => insert(item),
                child:Text(item.label),
              )),
          ]),
        ],
        TextField(
          controller:widget.controller,
          focusNode:focus,
          minLines:4, maxLines:12,
          onChanged:(_){if(overflow)setState(()=>overflow=false);},
          decoration: InputDecoration(
            labelText:'What would you like to build?',
            counterText:'${value.text.length} / $promptLimit',
            errorMaxLines:3,
            errorText:tooLong ? 'Shorten your brief before continuing.'
              : overflow ? 'This improvement will not fit. Your brief is unchanged.' : null,
          ),
        ),
      ]);
    },
  );
}
