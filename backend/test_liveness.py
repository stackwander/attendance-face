from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock, patch

import numpy as np

from .config import LivenessConfig, RecognitionConfig
from .store import Store
from .vision import AttendanceScanner, Face, FaceEngine, LivenessModel, ModelsUnavailable


class LivenessTests(TestCase):
    def test_minifasnet_uses_raw_bgr_and_class_one(self):
        detector = LivenessModel(Path("unused.onnx"), threshold=0.75)
        detector.network = Mock()
        frame = np.full((120, 160, 3), [36, 112, 228], dtype=np.uint8)
        detector.network.forward.return_value = np.array([[0, 8, 0]], dtype=np.float32)
        self.assertTrue(detector.passes(frame, (52, 30, 50, 60)))
        blob = detector.network.setInput.call_args.args[0]
        self.assertEqual(blob.shape, (1, 3, 80, 80))
        np.testing.assert_array_equal(blob[0, :, 40, 40], [36, 112, 228])

        detector.network.forward.return_value = np.array([[8, 0, 0]], dtype=np.float32)
        self.assertFalse(detector.passes(frame, (52, 30, 50, 60)))

    def test_toggle_and_rejected_frames_restart_attendance_confirmation(self):
        with TemporaryDirectory() as folder:
            store = Store(Path(folder))
            store.add_employee({"id": "QA1", "name": "Test Person", "department": ""}, [])
            config = RecognitionConfig()
            engine = FaceEngine(Path(folder), config, LivenessConfig(), store)
            scanner = AttendanceScanner(engine, store, config)
            frame = np.zeros((80, 80, 3), dtype=np.uint8)
            matched = Face((0.2, 0.2, 0.5, 0.5), "QA1", "Test Person")

            with patch.object(engine, "scan", return_value=[matched]) as detect:
                for _ in range(config.confirm_frames - 1):
                    self.assertFalse(scanner.scan(frame, "webcam", "test", "in")["recorded"])

                with self.assertRaises(ModelsUnavailable):
                    scanner.set_liveness(True)
                self.assertFalse(Store(Path(folder)).liveness_enabled(False))

                with patch.object(engine.liveness, "prepare"):
                    scanner.set_liveness(True)
                self.assertTrue(Store(Path(folder)).liveness_enabled(False))

                passed = Face(matched.box, matched.employee_id, matched.name, liveness="passed")
                rejected = Face(matched.box, matched.employee_id, matched.name, liveness="rejected")
                detect.return_value = [passed]
                self.assertFalse(scanner.scan(frame, "webcam", "test", "in")["recorded"])

                detect.return_value = [rejected]
                self.assertFalse(scanner.scan(frame, "webcam", "test", "in")["recorded"])

                detect.return_value = [passed]
                for _ in range(config.confirm_frames - 1):
                    self.assertFalse(scanner.scan(frame, "webcam", "test", "in")["recorded"])
                self.assertEqual(scanner.scan(frame, "webcam", "test", "in")["recorded"], ["QA1"])
