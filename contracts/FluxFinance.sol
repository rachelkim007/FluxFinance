// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FHESafeMath} from "confidential-contracts-v91/contracts/utils/FHESafeMath.sol";

interface IConfidentialToken {
    function confidentialBalanceOf(address account) external view returns (euint64);
    function confidentialTransfer(address to, euint64 amount) external returns (euint64);
    function confidentialTransferFrom(
        address from,
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external returns (euint64);
    function mint(address to, uint64 amount) external returns (euint64);
    function mintEncrypted(address to, euint64 amount) external returns (euint64);
    function minter() external view returns (address);
}

contract FluxFinance is ZamaEthereumConfig {
    using FHESafeMath for euint64;

    enum TokenType {
        CETH,
        CUSDT,
        CZAMA
    }

    struct TokenConfig {
        IConfidentialToken token;
        uint64 claimAmount;
    }

    mapping(TokenType => TokenConfig) private _tokenConfig;
    mapping(address => mapping(TokenType => euint64)) private _staked;
    mapping(address => mapping(TokenType => euint64)) private _borrowed;
    mapping(address => bool) public hasClaimed;

    event Claimed(address indexed user, TokenType tokenType, euint64 amount);
    event Staked(address indexed user, TokenType tokenType, euint64 amount);
    event Withdrawn(address indexed user, TokenType tokenType, euint64 amount);
    event Borrowed(address indexed user, TokenType tokenType, euint64 amount);
    event Repaid(address indexed user, TokenType tokenType, euint64 amount);

    constructor(
        address cEth,
        address cUsdt,
        address cZama,
        uint64 claimEth,
        uint64 claimUsdt,
        uint64 claimZama
    ) {
        _tokenConfig[TokenType.CETH] = TokenConfig(IConfidentialToken(cEth), claimEth);
        _tokenConfig[TokenType.CUSDT] = TokenConfig(IConfidentialToken(cUsdt), claimUsdt);
        _tokenConfig[TokenType.CZAMA] = TokenConfig(IConfidentialToken(cZama), claimZama);
    }

    function claim() external returns (bool) {
        require(!hasClaimed[msg.sender], "Already claimed");
        hasClaimed[msg.sender] = true;

        _claimFor(msg.sender, TokenType.CETH);
        _claimFor(msg.sender, TokenType.CUSDT);
        _claimFor(msg.sender, TokenType.CZAMA);

        return true;
    }

    function stake(TokenType tokenType, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        returns (euint64)
    {
        TokenConfig storage config = _tokenConfig[tokenType];
        euint64 transferred = config.token.confidentialTransferFrom(msg.sender, address(this), encryptedAmount, inputProof);

        transferred = _shareAccess(transferred, msg.sender);
        _staked[msg.sender][tokenType] = _increaseBalance(_staked[msg.sender][tokenType], transferred, msg.sender);

        emit Staked(msg.sender, tokenType, transferred);
        return transferred;
    }

    function withdraw(TokenType tokenType, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        returns (euint64)
    {
        TokenConfig storage config = _tokenConfig[tokenType];
        euint64 requested = FHE.fromExternal(encryptedAmount, inputProof);
        euint64 withdrawable = _withdrawableBalance(msg.sender, tokenType);
        ebool canWithdraw = FHE.ge(withdrawable, requested);
        euint64 amount = _shareAccess(FHE.select(canWithdraw, requested, FHE.asEuint64(0)), msg.sender);

        FHE.allow(amount, address(config.token));
        (euint64 updatedStake, euint64 appliedAmount) =
            _decreasePosition(_staked[msg.sender][tokenType], amount, msg.sender);
        _staked[msg.sender][tokenType] = updatedStake;
        FHE.allow(appliedAmount, address(config.token));

        config.token.confidentialTransfer(msg.sender, appliedAmount);

        emit Withdrawn(msg.sender, tokenType, appliedAmount);
        return appliedAmount;
    }

    function borrow(TokenType tokenType, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        returns (euint64)
    {
        TokenConfig storage config = _tokenConfig[tokenType];
        euint64 requested = FHE.fromExternal(encryptedAmount, inputProof);
        euint64 capacity = _borrowCapacity(msg.sender, tokenType);
        ebool allowed = FHE.ge(capacity, requested);
        euint64 amount = _shareAccess(FHE.select(allowed, requested, FHE.asEuint64(0)), msg.sender);

        FHE.allow(amount, address(config.token));
        _borrowed[msg.sender][tokenType] = _increaseBalance(_borrowed[msg.sender][tokenType], amount, msg.sender);
        config.token.mintEncrypted(msg.sender, amount);

        emit Borrowed(msg.sender, tokenType, amount);
        return amount;
    }

    function repay(TokenType tokenType, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        returns (euint64)
    {
        TokenConfig storage config = _tokenConfig[tokenType];
        euint64 transferred = config.token.confidentialTransferFrom(msg.sender, address(this), encryptedAmount, inputProof);
        transferred = _shareAccess(transferred, msg.sender);

        (euint64 updatedDebt, euint64 appliedAmount) =
            _decreasePosition(_borrowed[msg.sender][tokenType], transferred, msg.sender);
        _borrowed[msg.sender][tokenType] = updatedDebt;

        emit Repaid(msg.sender, tokenType, appliedAmount);
        return appliedAmount;
    }

    function getTokenAddresses() external view returns (address cEth, address cUsdt, address cZama) {
        return (
            address(_tokenConfig[TokenType.CETH].token),
            address(_tokenConfig[TokenType.CUSDT].token),
            address(_tokenConfig[TokenType.CZAMA].token)
        );
    }

    function getClaimAmounts() external view returns (uint64 cEth, uint64 cUsdt, uint64 cZama) {
        return (
            _tokenConfig[TokenType.CETH].claimAmount,
            _tokenConfig[TokenType.CUSDT].claimAmount,
            _tokenConfig[TokenType.CZAMA].claimAmount
        );
    }

    function getStakedBalance(address user, TokenType tokenType) external view returns (euint64) {
        return _staked[user][tokenType];
    }

    function getBorrowedBalance(address user, TokenType tokenType) external view returns (euint64) {
        return _borrowed[user][tokenType];
    }

    function getAccountState(address user)
        external
        view
        returns (euint64[3] memory balances, euint64[3] memory stakedPositions, euint64[3] memory borrowedPositions)
    {
        balances[0] = _tokenConfig[TokenType.CETH].token.confidentialBalanceOf(user);
        balances[1] = _tokenConfig[TokenType.CUSDT].token.confidentialBalanceOf(user);
        balances[2] = _tokenConfig[TokenType.CZAMA].token.confidentialBalanceOf(user);

        stakedPositions[0] = _staked[user][TokenType.CETH];
        stakedPositions[1] = _staked[user][TokenType.CUSDT];
        stakedPositions[2] = _staked[user][TokenType.CZAMA];

        borrowedPositions[0] = _borrowed[user][TokenType.CETH];
        borrowedPositions[1] = _borrowed[user][TokenType.CUSDT];
        borrowedPositions[2] = _borrowed[user][TokenType.CZAMA];
    }

    function _increaseBalance(euint64 currentValue, euint64 delta, address owner) private returns (euint64) {
        (ebool success, euint64 updated) = FHESafeMath.tryIncrease(currentValue, delta);
        euint64 nextValue = FHE.select(success, updated, currentValue);
        return _shareAccess(nextValue, owner);
    }

    function _decreasePosition(euint64 currentValue, euint64 delta, address owner)
        private
        returns (euint64 resultingValue, euint64 appliedDelta)
    {
        (ebool success, euint64 updated) = FHESafeMath.tryDecrease(currentValue, delta);
        resultingValue = _shareAccess(FHE.select(success, updated, currentValue), owner);
        appliedDelta = _shareAccess(FHE.select(success, delta, FHE.asEuint64(0)), owner);
    }

    function _claimFor(address user, TokenType tokenType) private {
        TokenConfig storage config = _tokenConfig[tokenType];
        euint64 minted = config.token.mint(user, config.claimAmount);
        emit Claimed(user, tokenType, minted);
    }

    function _withdrawableBalance(address user, TokenType tokenType) private returns (euint64) {
        euint64 protectedDebt = FHE.mul(_borrowed[user][tokenType], 2);
        (ebool safe, euint64 remaining) = FHESafeMath.trySub(_staked[user][tokenType], protectedDebt);
        euint64 withdrawable = FHE.select(safe, remaining, FHE.asEuint64(0));
        return _shareAccess(withdrawable, user);
    }

    function _borrowCapacity(address user, TokenType tokenType) private returns (euint64) {
        euint64 halfStake = FHE.div(_staked[user][tokenType], 2);
        (ebool safe, euint64 remaining) = FHESafeMath.trySub(halfStake, _borrowed[user][tokenType]);
        euint64 capacity = FHE.select(safe, remaining, FHE.asEuint64(0));
        return _shareAccess(capacity, user);
    }

    function _shareAccess(euint64 value, address user) private returns (euint64) {
        if (FHE.isInitialized(value)) {
            FHE.allowThis(value);
            FHE.allow(value, address(this));
            FHE.allow(value, user);
        }
        return value;
    }
}
