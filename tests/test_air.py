"""Qualidade do ar, UV e fase da lua (sem rede). Rodar: py -3 tests/test_air.py"""
import datetime as dt
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "windows" / "server"))
import air  # noqa: E402
import weather  # noqa: E402

RAW = {"current": {"time": "2026-11-30T12:00", "european_aqi": 35, "pm2_5": 8.2, "pm10": 14.04,
                   "ozone": 70.0, "nitrogen_dioxide": 11.5}}


class AirTests(unittest.TestCase):
    def test_parse_and_band(self):
        a = air.parse_air(RAW)
        self.assertEqual((a["aqi"], a["band"], a["pm25"], a["pm10"], a["o3"], a["no2"]), (35.0, "Razoável", 8.2, 14.0, 70.0, 11.5))

    def test_missing_fields_stay_out(self):
        a = air.parse_air({"current": {"pm2_5": 5, "european_aqi": None}})
        self.assertEqual(set(a), {"pm25"})
        self.assertNotIn("band", a)

    def test_invalid(self):
        for bad in (None, {}, {"current": {}}, {"current": {"pm10": "x"}}):
            with self.assertRaises(ValueError):
                air.parse_air(bad)

    def test_bands(self):
        self.assertEqual([air.band(x) for x in (0, 20, 21, 61, 100, 101)], ["Boa", "Boa", "Razoável", "Ruim", "Muito ruim", "Extremo"])
        self.assertIsNone(air.band(None))
        self.assertIsNone(air.band(True))

    def test_moon_phases(self):
        full = air.moon(dt.datetime(2026, 11, 24, 14, 53, tzinfo=dt.timezone.utc))   # lua cheia de 24/11/2026
        self.assertEqual(full["name"], "Lua cheia")
        self.assertGreaterEqual(full["illum"], 97)
        new = air.moon(dt.datetime(2026, 12, 9, 23, 52, tzinfo=dt.timezone.utc))      # lua nova de 09/12/2026
        self.assertEqual(new["name"], "Lua nova")
        self.assertLessEqual(new["illum"], 3)


class WeatherAirTests(unittest.TestCase):
    PLACE = {"name": "X", "admin": "", "country": "BR", "lat": -23.5, "lon": -46.6}

    def make(self, air_fn):
        d = tempfile.mkdtemp()
        fc = {"current": {"time": "2026-11-30T12:00", "temperature_2m": 25, "uv_index": 7.4, "weather_code": 0, "is_day": 1},
              "daily": {"time": ["2026-11-30"], "uv_index_max": [9.1], "weather_code": [0]}}
        return weather.Weather(Path(d), {"place": dict(self.PLACE), "units": "metric"}, forecast_fn=lambda p, u: fc, air_fn=air_fn)

    def test_uv_air_moon_in_state(self):
        w = self.make(lambda p: RAW)
        w.refresh()
        st = w.state()
        self.assertEqual(st["current"]["uv"], 7.4)
        self.assertEqual(st["daily"][0]["uv"], 9.1)
        self.assertEqual(st["air"]["band"], "Razoável")
        self.assertIn("name", st["moon"])
        self.assertTrue(st["moon"]["south"])   # lat -23.5

    def test_air_failure_keeps_forecast_and_last_air(self):
        calls = []

        def fn(p):
            calls.append(1)
            if len(calls) > 1:
                raise OSError("sem rede")
            return RAW
        w = self.make(fn)
        w.refresh()
        w.refresh()
        st = w.state()
        self.assertIn("current", st)
        self.assertEqual(st["air"]["aqi"], 35.0)

    def test_no_air_is_absent_not_invented(self):
        w = self.make(None)
        w.refresh()
        self.assertNotIn("air", w.state())

    def test_set_place_drops_air(self):
        w = self.make(lambda p: RAW)
        w.refresh()
        w.set_place(dict(self.PLACE, name="Y"))
        self.assertIsNone(w.air)


if __name__ == "__main__":
    unittest.main()
