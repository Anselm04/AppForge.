import 'package:appforge_brief_editor/brief_editor.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('context changes priority without duplicate suggestions', () {
    expect(suggestions('book a haircut').first.label, 'Protect bookings');
    expect(suggestions('track shop stock').first.label, 'Keep stock accurate');
    expect(suggestions('paid subscription').first.label, 'Control usage costs');
    final labels=suggestions('staff login').map((s)=>s.label);
    expect(labels.toSet().length,labels.length);
  });
  test('exact limit, unicode overflow and deduplication', () {
    const item=Improvement('Test','🚀');
    final draft='x'*(promptLimit-4);
    final accepted=appendImprovement(draft,item)!;
    expect(accepted.length,promptLimit);
    expect(appendImprovement(accepted,item),accepted);
    expect(appendImprovement('${draft}x',item),isNull);
  });
  testWidgets('selecting a suggestion changes only the supplied editable draft', (tester) async {
    final draft=TextEditingController(text:' Book appointments ');
    addTearDown(draft.dispose);
    await tester.pumpWidget(MaterialApp(home:Scaffold(body:SingleChildScrollView(child:BriefEditor(controller:draft)))));
    await tester.tap(find.text('Protect bookings'));
    await tester.pump();
    expect(draft.text,startsWith(' Book appointments \n\nPrevent overlapping'));
    expect(draft.selection.baseOffset,draft.text.length);
    expect(find.text('Protect bookings'),findsNothing);
    await tester.enterText(find.byType(TextField),'shop stock');
    await tester.pump();
    expect(find.text('Keep stock accurate'),findsOneWidget);
  });
}
