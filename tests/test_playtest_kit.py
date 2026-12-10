"""Checks for the community playtest kit (docs/community/playtest and the GitHub issue forms).

The kit is documentation, but two parts are machine-readable and easy to break:
the feedback form JSON Schema and the GitHub issue forms. These tests keep the
form's category vocabulary in step with the game's /api/feedback endpoint and
make sure the form can never quietly start collecting direct identifiers.
"""

import copy
import json
import re
import typing
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KIT = ROOT / "docs" / "community" / "playtest"
SCHEMA_PATH = KIT / "feedback-form.schema.json"
ISSUE_FORMS = ROOT / ".github" / "ISSUE_TEMPLATE"

try:
    import jsonschema
except ImportError:  # pragma: no cover - depends on the local environment
    jsonschema = None

try:
    import yaml
except ImportError:  # pragma: no cover - depends on the local environment
    yaml = None

# Whole-token identifiers (split on "_" / "-"), plus substrings that are never innocent.
IDENTIFIER_TOKENS = {"email", "mail", "name", "firstname", "lastname", "surname", "fullname",
                     "username", "phone", "mobile", "tel", "ip", "address", "postcode",
                     "zip", "dob", "birthday", "ssn", "handle", "discord", "twitter"}
IDENTIFIER_SUBSTRINGS = ("email", "e_mail", "phone", "address", "name", "ipaddr", "ip_addr")

PY_TYPES = {"object": dict, "array": list, "string": str, "boolean": bool, "null": type(None)}


def load_schema():
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def iter_property_schemas(node, path="$"):
    """Yield (path, schema) for every object schema that declares properties."""
    if isinstance(node, dict):
        if isinstance(node.get("properties"), dict):
            yield path, node
        for key, value in node.items():
            if key == "examples":
                continue
            yield from iter_property_schemas(value, f"{path}.{key}")
    elif isinstance(node, list):
        for index, value in enumerate(node):
            yield from iter_property_schemas(value, f"{path}[{index}]")


def looks_like_identifier(field):
    lowered = field.lower()
    tokens = set(re.split(r"[_\-]+", lowered))
    return bool(tokens & IDENTIFIER_TOKENS) or any(part in lowered for part in IDENTIFIER_SUBSTRINGS)


def mini_validate(instance, schema, root, path="$"):
    """Small fallback validator for the keywords this schema uses. Returns a list of errors."""
    if "$ref" in schema:
        target = root
        for part in schema["$ref"].lstrip("#/").split("/"):
            target = target[part]
        return mini_validate(instance, target, root, path)
    errors = []
    kind = schema.get("type")
    if kind == "integer":
        if not isinstance(instance, int) or isinstance(instance, bool):
            return [f"{path}: expected integer"]
    elif kind is not None and (not isinstance(instance, PY_TYPES[kind])
                               or (kind != "boolean" and isinstance(instance, bool))):
        return [f"{path}: expected {kind}"]
    if "const" in schema and instance != schema["const"]:
        errors.append(f"{path}: expected const {schema['const']!r}")
    if "enum" in schema and instance not in schema["enum"]:
        errors.append(f"{path}: {instance!r} not in enum")
    if isinstance(instance, str):
        if len(instance) < schema.get("minLength", 0):
            errors.append(f"{path}: too short")
        if "maxLength" in schema and len(instance) > schema["maxLength"]:
            errors.append(f"{path}: too long")
        if "pattern" in schema and not re.search(schema["pattern"], instance):
            errors.append(f"{path}: does not match {schema['pattern']}")
    if isinstance(instance, int) and not isinstance(instance, bool):
        if "minimum" in schema and instance < schema["minimum"]:
            errors.append(f"{path}: below minimum")
        if "maximum" in schema and instance > schema["maximum"]:
            errors.append(f"{path}: above maximum")
    if isinstance(instance, dict):
        properties = schema.get("properties", {})
        for key in schema.get("required", []):
            if key not in instance:
                errors.append(f"{path}: missing required {key!r}")
        for key, value in instance.items():
            if key in properties:
                errors.extend(mini_validate(value, properties[key], root, f"{path}.{key}"))
            elif schema.get("additionalProperties") is False:
                errors.append(f"{path}: unexpected property {key!r}")
    return errors


def validation_errors(instance, schema):
    errors = mini_validate(instance, schema, schema)
    if jsonschema is not None:
        validator_cls = jsonschema.validators.validator_for(schema)
        validator = validator_cls(schema, format_checker=validator_cls.FORMAT_CHECKER)
        errors += [error.message for error in validator.iter_errors(instance)]
    return errors


class FeedbackFormSchemaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.schema = load_schema()

    def test_schema_is_draft_2020_12_and_well_formed(self):
        self.assertEqual(self.schema["$schema"], "https://json-schema.org/draft/2020-12/schema")
        self.assertEqual(self.schema["type"], "object")
        if jsonschema is not None:
            jsonschema.Draft202012Validator.check_schema(self.schema)

    def test_category_enum_matches_feedback_api(self):
        from echelon.web_api import FeedbackRequest

        api_categories = list(typing.get_args(FeedbackRequest.model_fields["category"].annotation))
        self.assertEqual(api_categories, ["gameplay", "controls", "performance", "bug", "other"])
        self.assertEqual(self.schema["properties"]["category"]["enum"], api_categories)

    def test_overall_rating_matches_feedback_api_range(self):
        from echelon.web_api import FeedbackRequest

        bounds = {}
        for item in FeedbackRequest.model_fields["rating"].metadata:
            for attribute in ("ge", "le"):
                if getattr(item, attribute, None) is not None:
                    bounds[attribute] = getattr(item, attribute)
        rating = self.schema["properties"]["overall_rating"]
        self.assertEqual(rating["type"], "integer")
        self.assertEqual((rating["minimum"], rating["maximum"]), (bounds["ge"], bounds["le"]))

    def test_every_object_rejects_additional_properties(self):
        object_schemas = list(iter_property_schemas(self.schema))
        self.assertGreaterEqual(len(object_schemas), 4)  # root, tasks, answers, taskResult
        for path, node in object_schemas:
            with self.subTest(path=path):
                self.assertIs(node.get("additionalProperties"), False)

    def test_no_property_looks_like_a_direct_identifier(self):
        for path, node in iter_property_schemas(self.schema):
            for field in node["properties"]:
                with self.subTest(path=path, field=field):
                    self.assertFalse(looks_like_identifier(field), f"{field} looks like an identifier")
        # The checker itself must catch the obvious cases.
        for bad in ("email", "tester_name", "phone_number", "ip", "home_address", "username"):
            self.assertTrue(looks_like_identifier(bad), bad)
        self.assertFalse(looks_like_identifier("multiplayer_room"))

    def test_required_fields_and_constraints(self):
        properties = self.schema["properties"]
        for field in ("tester_id", "build", "browser", "device", "session_date", "tasks",
                      "overall_rating", "category", "would_play_again", "consent_to_quote"):
            self.assertIn(field, self.schema["required"])
        self.assertEqual(properties["tester_id"]["pattern"], r"^T\d{2,3}$")
        self.assertEqual(properties["session_date"]["format"], "date")
        self.assertEqual(properties["consent_to_quote"]["type"], "boolean")
        self.assertEqual(properties["would_play_again"]["type"], "string")
        self.assertTrue(properties["would_play_again"]["enum"])
        for field, answer in properties["answers"]["properties"].items():
            with self.subTest(answer=field):
                self.assertEqual(answer["type"], "string")
                self.assertIsInstance(answer["maxLength"], int)
        task = self.schema["$defs"]["taskResult"]["properties"]
        self.assertEqual((task["difficulty"]["minimum"], task["difficulty"]["maximum"]), (1, 5))
        self.assertEqual(set(properties["tasks"]["properties"]),
                         {"quick_battle", "issue_orders", "after_action_report", "watch_replay",
                          "ai_arena", "multiplayer_room"})
        self.assertNotIn("multiplayer_room", properties["tasks"]["required"])

    def test_examples_are_valid(self):
        examples = self.schema["examples"]
        self.assertEqual(len(examples), 2)
        for index, example in enumerate(examples):
            with self.subTest(example=index):
                self.assertEqual(validation_errors(example, self.schema), [])

    def test_invalid_forms_are_rejected(self):
        base = self.schema["examples"][0]
        mutations = {
            "extra email field": lambda form: form.update(email="someone@example.com"),
            "name in tasks": lambda form: form["tasks"].update(tester_name="Alex"),
            "bad tester id": lambda form: form.update(tester_id="Alex"),
            "rating too high": lambda form: form.update(overall_rating=6),
            "unknown category": lambda form: form.update(category="graphics"),
            "difficulty zero": lambda form: form["tasks"]["quick_battle"].update(difficulty=0),
            "answer too long": lambda form: form["answers"].update(one_change="x" * 501),
            "missing consent": lambda form: form.pop("consent_to_quote"),
            "consent as string": lambda form: form.update(consent_to_quote="yes"),
        }
        for label, mutate in mutations.items():
            with self.subTest(case=label):
                form = copy.deepcopy(base)
                mutate(form)
                self.assertTrue(mini_validate(form, self.schema, self.schema), label)
                if jsonschema is not None:
                    self.assertFalse(jsonschema.Draft202012Validator(self.schema).is_valid(form), label)


class KitDocumentsTests(unittest.TestCase):
    def test_all_kit_documents_exist_and_are_not_empty(self):
        for name in ("PLAYTEST-SCRIPT.md", "CHECKLIST.md", "FEEDBACK-FORM.md", "BUG-REPORT-TEMPLATE.md"):
            with self.subTest(document=name):
                text = (KIT / name).read_text(encoding="utf-8")
                self.assertGreater(len(text), 500)

    def test_human_form_mentions_every_schema_field(self):
        schema = load_schema()
        text = (KIT / "FEEDBACK-FORM.md").read_text(encoding="utf-8")
        fields = set(schema["properties"]) | set(schema["properties"]["answers"]["properties"])
        fields |= set(schema["properties"]["tasks"]["properties"])
        for field in fields:
            with self.subTest(field=field):
                self.assertTrue(f"`{field}" in text or f".{field}`" in text, field)


@unittest.skipIf(yaml is None, "PyYAML is not installed")
class IssueFormTests(unittest.TestCase):
    ALLOWED_TYPES = {"markdown", "input", "textarea", "dropdown", "checkboxes"}

    def load(self, name):
        return yaml.safe_load((ISSUE_FORMS / name).read_text(encoding="utf-8"))

    def check_form(self, name, label):
        form = self.load(name)
        self.assertEqual(set(form), {"name", "description", "title", "labels", "body"})
        self.assertIn(label, form["labels"])
        ids = []
        for item in form["body"]:
            self.assertIn(item["type"], self.ALLOWED_TYPES)
            if item["type"] == "markdown":
                continue
            ids.append(item["id"])
            self.assertTrue(item["attributes"]["label"])
            for option in item["attributes"].get("options", []):
                # YAML would turn bare Yes/No into booleans, which GitHub rejects.
                self.assertIsInstance(option if item["type"] == "dropdown" else option["label"], str)
        self.assertEqual(len(ids), len(set(ids)), "issue form ids must be unique")
        intro = form["body"][0]
        self.assertEqual(intro["type"], "markdown")
        self.assertIn("email", intro["attributes"]["value"].lower())
        self.assertIn("personal data", intro["attributes"]["value"].lower())
        return form

    def test_bug_report_form(self):
        form = self.check_form("bug_report.yml", "bug")
        required = {item["id"] for item in form["body"]
                    if item.get("validations", {}).get("required")}
        self.assertTrue({"steps", "expected", "actual", "build", "browser", "severity"} <= required)

    def test_playtest_feedback_form(self):
        form = self.check_form("playtest_feedback.yml", "playtest")
        by_id = {item.get("id"): item for item in form["body"]}
        self.assertEqual(by_id["category"]["attributes"]["options"],
                         load_schema()["properties"]["category"]["enum"])
        self.assertEqual(len(by_id["overall_rating"]["attributes"]["options"]), 5)


if __name__ == "__main__":
    unittest.main()
