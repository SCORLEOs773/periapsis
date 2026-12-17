from __future__ import annotations

import math
from dataclasses import dataclass
import numpy as np

G_AU = 4.0 * math.pi**2


@dataclass
class SystemState:
    masses: np.ndarray      # shape (N,) in solar masses
    positions: np.ndarray   # shape (N, 3) in AU
    velocities: np.ndarray  # shape (N, 3) in AU/yr
    softening_au: float = 1e-9


def compute_accelerations(masses: np.ndarray, positions: np.ndarray, softening_au: float = 0.0) -> np.ndarray:
    """Pairwise Newtonian gravitational acceleration in AU/yr^2."""
    diff = positions[None, :, :] - positions[:, None, :]  # r_j - r_i, shape (N, N, 3)
    dist_sq = np.sum(diff**2, axis=-1) + softening_au**2
    n_bodies = masses.shape[0]
    np.fill_diagonal(dist_sq, np.inf)

    inv_dist3 = 1.0 / (dist_sq * np.sqrt(dist_sq))
    # a_i = G * sum_{j != i} m_j * (r_j - r_i) / |r_j - r_i|^3
    acc = G_AU * np.einsum("j,ijk->ik", masses, diff * inv_dist3[..., None])
    return acc


def compute_total_energy(masses: np.ndarray, positions: np.ndarray, velocities: np.ndarray) -> tuple[float, float, float]:
    """Returns (total_energy, kinetic_energy, potential_energy) in M_sun * AU^2 / yr^2."""
    speed_sq = np.sum(velocities**2, axis=-1)
    kinetic = 0.5 * float(np.sum(masses * speed_sq))

    potential = 0.0
    n_bodies = masses.shape[0]
    for i in range(n_bodies):
        for j in range(i + 1, n_bodies):
            dist = float(np.linalg.norm(positions[j] - positions[i]))
            if dist > 0.0:
                potential -= G_AU * float(masses[i] * masses[j]) / dist

    return kinetic + potential, kinetic, potential


def step_velocity_verlet(state: SystemState, dt: float) -> None:
    """Advance state in-place by time step dt (years) using Velocity Verlet."""
    acc0 = compute_accelerations(state.masses, state.positions, state.softening_au)
    state.positions += state.velocities * dt + 0.5 * acc0 * (dt**2)
    acc1 = compute_accelerations(state.masses, state.positions, state.softening_au)
    state.velocities += 0.5 * (acc0 + acc1) * dt


def make_circular_two_body(primary_mass: float = 1.0, semi_major_axis_au: float = 1.0) -> SystemState:
    """Create a circular two-body orbit in the xy-plane."""
    total_mass = primary_mass
    orbital_speed = math.sqrt(G_AU * total_mass / semi_major_axis_au)

    masses = np.array([primary_mass, 3.003e-6], dtype=np.float64)
    positions = np.array(
        [
            [0.0, 0.0, 0.0],
            [semi_major_axis_au, 0.0, 0.0],
        ],
        dtype=np.float64,
    )
    velocities = np.array(
        [
            [0.0, 0.0, 0.0],
            [0.0, orbital_speed, 0.0],
        ],
        dtype=np.float64,
    )
    return SystemState(masses=masses, positions=positions, velocities=velocities)


if __name__ == "__main__":
    sim = make_circular_two_body(primary_mass=1.0, semi_major_axis_au=1.0)
    e0, _, _ = compute_total_energy(sim.masses, sim.positions, sim.velocities)

    dt = 1.0 / 365.25  # 1 day in years
    steps = 36525     # 100 years
    for _ in range(steps):
        step_velocity_verlet(sim, dt)

    e1, _, _ = compute_total_energy(sim.masses, sim.positions, sim.velocities)
    rel_drift = abs(e1 - e0) / abs(e0)
    print(f"100-yr Earth-like orbit relative energy drift: {rel_drift:.3e} ({rel_drift * 100:.6f}%)")