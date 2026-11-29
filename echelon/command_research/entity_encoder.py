"""Shared formation encoder for the fixed Command observation v1 layout."""
import torch
from torch import nn
from stable_baselines3.common.torch_layers import BaseFeaturesExtractor

from .env import ENTITY_FEATURES, GLOBAL_FEATURES, MAX_UNITS


class EntityEncoder(BaseFeaturesExtractor):
    """Encode each entity with shared weights, then pool each army separately.

This reduces dependence on formation ordering in the state encoder. The
candidate action head still uses fixed slots, so the whole policy is not
permutation invariant and larger-battle support is not implied.
    """

    def __init__(self, observation_space, embedding_dim=32):
        super().__init__(observation_space, features_dim=embedding_dim * 2 + GLOBAL_FEATURES)
        expected = MAX_UNITS * 2 * ENTITY_FEATURES + GLOBAL_FEATURES
        if observation_space.shape != (expected,):
            raise ValueError("EntityEncoder requires Command observation v1")
        self.encoder = nn.Sequential(nn.Linear(ENTITY_FEATURES, embedding_dim), nn.Tanh(),
                                     nn.Linear(embedding_dim, embedding_dim), nn.Tanh())

    def forward(self, observations: torch.Tensor) -> torch.Tensor:
        entities = observations[:, :MAX_UNITS * 2 * ENTITY_FEATURES].reshape(
            -1, 2, MAX_UNITS, ENTITY_FEATURES)
        presence = entities[..., :1]
        encoded = self.encoder(entities) * presence
        pooled = encoded.sum(dim=2) / presence.sum(dim=2).clamp(min=1)
        global_features = observations[:, -GLOBAL_FEATURES:]
        return torch.cat((pooled[:, 0], pooled[:, 1], global_features), dim=1)
