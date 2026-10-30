from __future__ import annotations

from src.providers.ai.prompts import format_known_children


def test_formats_a_single_child_with_a_grade():
    assert format_known_children([{"firstName": "Viaan", "grade": "Grade 1"}]) == "Viaan (grade: Grade 1)"


def test_formats_multiple_children_with_grades():
    result = format_known_children(
        [
            {"firstName": "Viaan", "grade": "Grade 1"},
            {"firstName": "Aisha", "grade": "3"},
        ]
    )
    assert result == "Viaan (grade: Grade 1), Aisha (grade: 3)"


def test_returns_none_for_an_empty_list():
    assert format_known_children([]) is None


def test_skips_children_with_no_recorded_grade_and_returns_none_if_that_leaves_nobody():
    assert format_known_children([{"firstName": "Viaan", "grade": None}]) is None


def test_skips_only_the_ungraded_children_when_others_have_a_grade():
    result = format_known_children(
        [
            {"firstName": "Viaan", "grade": "Grade 1"},
            {"firstName": "NoGradeYet", "grade": None},
        ]
    )
    assert result == "Viaan (grade: Grade 1)"


def test_does_not_double_wrap_a_grade_value_that_already_says_grade():
    # Child.grade is free text with no enforced format - "Grade 1" is a real
    # stored value, not just "1" - must not become "grade: Grade Grade 1".
    result = format_known_children([{"firstName": "Viaan", "grade": "Grade 1"}])
    assert "Grade Grade" not in result
