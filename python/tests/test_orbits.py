from __future__ import annotations

import math
import numpy as np
from verify_integrator import (
    G_AU,
    compute_total_energy,
    make_circular_two_body,
    step_velocity_verlet,
)


def test_kepler_period_and_energy_conservation():
    sim = make_circular_two_body(primary_mass=1.0, semi_major_axis_au=1.0)
    e0, _, _ = compute_total_energy(sim.masses, sim.positions, sim.velocities)

    dt = 0.002  # ~0.73 days
    n_steps = 500  # 1.00 year
    for _ in range(n_steps):
        step_velocity_verlet(sim, dt)

    e1, _, _ = compute_total_energy(sim.masses, sim.positions, sim.velocities)
    rel_drift = abs(e1 - e0) / abs(e0)
    assert rel_drift < 1e-7

    planet_pos = sim.positions[1]
    assert math.isclose(planet_pos[0], 1.0, abs_tol=2e-3)
    assert math.isclose(planet_pos[1], 0.0, abs_tol=2e-3)
    assert math.isclose(float(np.linalg.norm(planet_pos)), 1.0, abs_tol=1e-4)


def test_gravitational_constant_value():
    assert math.isclose(G_AU, 39.47841760435743, rel_tol=1e-12)