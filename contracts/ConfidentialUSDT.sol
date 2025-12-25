// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {ERC7984} from "confidential-contracts-v91/contracts/token/ERC7984/ERC7984.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract ConfidentialUSDT is ERC7984, ZamaEthereumConfig, Ownable {
    address private _minter;

    event MinterUpdated(address indexed previousMinter, address indexed newMinter);

    constructor() ERC7984("cUSDT", "cUSDT", "") Ownable(msg.sender) {
        _minter = msg.sender;
    }

    function minter() external view returns (address) {
        return _minter;
    }

    function setMinter(address newMinter) external onlyOwner {
        require(newMinter != address(0), "Invalid minter");
        emit MinterUpdated(_minter, newMinter);
        _minter = newMinter;
    }

    function mint(address to, uint64 amount) external onlyMinter returns (euint64) {
        euint64 encryptedAmount = FHE.asEuint64(amount);
        return _mint(to, encryptedAmount);
    }

    function mintEncrypted(address to, euint64 amount) external onlyMinter returns (euint64) {
        return _mint(to, amount);
    }

    modifier onlyMinter() {
        require(msg.sender == _minter, "Caller is not minter");
        _;
    }
}
